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
