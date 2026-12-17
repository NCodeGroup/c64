// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID module's C API over libresidfp's SID class: up to three SIDs clocked together, the write log the core
// fills and interleaved stereo Float32 frames (docs/designs/sid.md).
#include <cstddef>
#include <cstdint>
#include <cstring>

#include "SID.h"

#define SID_EXPORT(name) extern "C" __attribute__((export_name(#name)))

namespace {

using reSIDfp::SID;

constexpr int SID_MAX = 3;
constexpr int SID_REGISTER_MASK = 0x1f;
constexpr int SID_LOG_ENTRIES = 4096;
constexpr unsigned SID_RUN_MAX_CYCLES = 32768;
// The engine gives at most one sample for each cycle it clocks, so the longest run fits both buffers.
constexpr int SID_OUT_FRAMES = SID_RUN_MAX_CYCLES;
constexpr double SID_CLOCK_MIN = 900000.0;
constexpr double SID_CLOCK_MAX = 1100000.0;
constexpr double SID_RATE_MIN = 8000.0;
constexpr double SID_RATE_MAX = 192000.0;
constexpr int SID_ERR_ARGUMENT = -1;
constexpr int SID_ERR_NOT_READY = -2;
constexpr double SID_FILTER_CURVE = 0.5;
// The range that gives the 6581's filter the uCox its constructor sets, 20e-6: uCox is (1 + 39 * range) * 1e-6.
constexpr double SID_6581_RANGE = 19.0 / 39.0;
constexpr float SID_SAMPLE_SCALE = 1.0f / 32768.0f;

struct LogEntry {
    uint32_t cycles;
    uint8_t sid;
    uint8_t reg;
    uint8_t value;
    uint8_t reserved;
};
static_assert(sizeof(LogEntry) == 8);

SID* g_sid[SID_MAX];
int g_count = 0;
double g_clockHz = 0.0;
double g_sampleRate = 0.0;
float g_pan[SID_MAX][2];
LogEntry g_log[SID_LOG_ENTRIES];
float g_out[SID_OUT_FRAMES * 2];
int16_t g_scratch[SID_OUT_FRAMES];

bool within(double value, double low, double high) { return value >= low && value <= high; }

// Replaces every SID with `count` SIDs on the 6581. The four filter setters come first: the engine leaves the
// Params they fill unset, and its State::saveState reads them. Their values are the engine's own defaults.
void create(double clockHz, double sampleRate, int count) {
    for (int i = 0; i < SID_MAX; i++) {
        delete g_sid[i];
        g_sid[i] = nullptr;
    }
    for (int i = 0; i < count; i++) {
        SID* sid = new SID;
        sid->setFilter6581Curve(SID_FILTER_CURVE);
        sid->setFilter6581Range(SID_6581_RANGE);
        sid->setFilter8580Curve(SID_FILTER_CURVE);
        sid->set6581caps(reSIDfp::CAPS470);
        sid->setChipModel(reSIDfp::MOS6581);
        sid->setCombinedWaveforms(reSIDfp::AVERAGE);
        sid->setSamplingParameters(clockHz, reSIDfp::RESAMPLE, sampleRate);
        sid->enableFilter(true);
        sid->reset();
        g_sid[i] = sid;
        g_pan[i][0] = 1.0f;
        g_pan[i][1] = 1.0f;
    }
    g_count = count;
    g_clockHz = clockHz;
    g_sampleRate = sampleRate;
}

}  // namespace

SID_EXPORT(sid_init) int sid_init(double clock_hz, double sample_rate, int sid_count) {
    if (!within(clock_hz, SID_CLOCK_MIN, SID_CLOCK_MAX)) return SID_ERR_ARGUMENT;
    if (!within(sample_rate, SID_RATE_MIN, SID_RATE_MAX)) return SID_ERR_ARGUMENT;
    if (sid_count < 1 || sid_count > SID_MAX) return SID_ERR_ARGUMENT;
    create(clock_hz, sample_rate, sid_count);
    return 0;
}

SID_EXPORT(sid_set_sample_rate) int sid_set_sample_rate(double sample_rate) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (!within(sample_rate, SID_RATE_MIN, SID_RATE_MAX)) return SID_ERR_ARGUMENT;
    if (sample_rate == g_sampleRate) return 0;
    for (int i = 0; i < g_count; i++) {
        g_sid[i]->setSamplingParameters(g_clockHz, reSIDfp::RESAMPLE, sample_rate);
    }
    g_sampleRate = sample_rate;
    return 0;
}

SID_EXPORT(sid_set_model) int sid_set_model(int index, int model) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (index < 0 || index >= g_count) return SID_ERR_ARGUMENT;
    if (model != reSIDfp::MOS6581 && model != reSIDfp::CSG8580) return SID_ERR_ARGUMENT;
    g_sid[index]->setChipModel(static_cast<reSIDfp::ChipModel>(model));
    return 0;
}

SID_EXPORT(sid_set_pan) int sid_set_pan(int index, float left, float right) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (index < 0 || index >= g_count) return SID_ERR_ARGUMENT;
    if (!within(left, 0.0, 1.0) || !within(right, 0.0, 1.0)) return SID_ERR_ARGUMENT;
    g_pan[index][0] = left;
    g_pan[index][1] = right;
    return 0;
}

SID_EXPORT(sid_set_paddles) int sid_set_paddles(int index, int x, int y) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (index < 0 || index >= g_count) return SID_ERR_ARGUMENT;
    if (x < 0 || x > 0xff || y < 0 || y > 0xff) return SID_ERR_ARGUMENT;
    g_sid[index]->setPaddle(static_cast<uint8_t>(x), static_cast<uint8_t>(y));
    return 0;
}

SID_EXPORT(sid_reset) int sid_reset(void) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    for (int i = 0; i < g_count; i++) {
        g_sid[i]->reset();
    }
    return 0;
}

namespace {

// Clocks every SID `cycles` cycles and mixes their samples into the output region from frame `frames` on. The SIDs
// share their clock and their resampler's setup and are clocked together, so each gives the same number of samples.
int clockAll(unsigned cycles, int frames) {
    if (cycles == 0) return frames;
    int produced = 0;
    for (int i = 0; i < g_count; i++) {
        const int samples = g_sid[i]->clock(cycles, g_scratch);
        if (i == 0) {
            produced = samples;
            std::memset(&g_out[frames * 2], 0, static_cast<size_t>(produced) * 2 * sizeof(float));
        }
        const int mixed = samples < produced ? samples : produced;
        for (int k = 0; k < mixed; k++) {
            const float sample = static_cast<float>(g_scratch[k]) * SID_SAMPLE_SCALE;
            g_out[(frames + k) * 2] += sample * g_pan[i][0];
            g_out[(frames + k) * 2 + 1] += sample * g_pan[i][1];
        }
    }
    return frames + produced;
}

}  // namespace

SID_EXPORT(sid_log_ptr) uint8_t* sid_log_ptr(void) { return reinterpret_cast<uint8_t*>(g_log); }

SID_EXPORT(sid_out_ptr) float* sid_out_ptr(void) { return g_out; }

SID_EXPORT(sid_run) int sid_run(unsigned cycles, int entries) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (cycles > SID_RUN_MAX_CYCLES || entries < 0 || entries > SID_LOG_ENTRIES) return SID_ERR_ARGUMENT;
    unsigned done = 0;
    int frames = 0;
    for (int e = 0; e < entries; e++) {
        const LogEntry& entry = g_log[e];
        unsigned at = entry.cycles < cycles ? entry.cycles : cycles;
        if (at < done) at = done;
        frames = clockAll(at - done, frames);
        done = at;
        if (entry.sid < g_count) g_sid[entry.sid]->write(entry.reg & SID_REGISTER_MASK, entry.value);
    }
    return clockAll(cycles - done, frames);
}

SID_EXPORT(sid_read) int sid_read(int index, int reg) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (index < 0 || index >= g_count) return SID_ERR_ARGUMENT;
    return g_sid[index]->read(reg & SID_REGISTER_MASK);
}
