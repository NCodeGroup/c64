// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID module's C API over libresidfp's SID class: up to three SIDs clocked together, the write log the core
// fills and interleaved stereo Float32 frames (docs/designs/sid.md).
#include <cstddef>
#include <cstdint>
#include <cstring>

#include "Filter6581.h"
#include "Filter8580.h"
#include "SID.h"
#include "State.h"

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

namespace {

// What State::saveState writes for a SID that resamples: the 616-byte State object and the two resamplers' rings.
constexpr int SID_ENGINE_STATE_BYTES = 33384;
constexpr int SID_STATE_HEADER_BYTES = 24;
constexpr int SID_STATE_SID_BYTES = SID_ENGINE_STATE_BYTES + 16;
constexpr int SID_STATE_MAX_BYTES = SID_STATE_HEADER_BYTES + SID_MAX * SID_STATE_SID_BYTES;

// The ranges the engine's code keeps the State fields it uses as indices in: a voice's accumulator and ring modulation
// mask take 24 bits, its waveform output and triangle and sawtooth pipeline 12, its attack, decay and release and a
// filter's volume 4, and a resampler's ring index stays below the 2,048 samples of its ring (SincResampler.h).
constexpr uint32_t SID_ACCUMULATOR_MASK = 0xffffff;
constexpr uint32_t SID_WAVE_MASK = 0xfff;
constexpr uint8_t SID_NIBBLE_MASK = 0x0f;
constexpr int SID_RESAMPLER_RING = 2048;
// A filter's cutoff takes 11 bits, and the 6581's filter reads a table of 2,048 entries at it (Filter6581.cpp); the
// engine's State object keeps only its low byte. Each SID has the two filters, the 6581's and the 8580's.
constexpr int32_t SID_CUTOFF_MASK = 0x7ff;
constexpr int32_t SID_CUTOFF_BYTE = 0xff;
constexpr int SID_FILTERS = 2;
static_assert(SID_ENGINE_STATE_BYTES == sizeof(reSIDfp::State) + 2 * 2 * SID_RESAMPLER_RING * sizeof(int32_t));

// The state region's header (docs/designs/sid.md, section 7).
struct StateHeader {
    double clockHz;
    double sampleRate;
    uint32_t count;
    uint32_t engineBytes;
};
static_assert(sizeof(StateHeader) == SID_STATE_HEADER_BYTES);

// What follows a SID's engine state: the noise generator's two words, which the engine leaves out, and the pan.
struct StateTail {
    uint32_t noiseWhite;
    int32_t noiseHighPass;
    float panLeft;
    float panRight;
};
static_assert(sizeof(StateTail) == SID_STATE_SID_BYTES - SID_ENGINE_STATE_BYTES);

// Reaches a private member with no change to the vendored headers: an explicit instantiation may name one, and
// reach(Tag{}) returns the pointer to it.
template <typename Tag, typename Tag::type Member>
struct Expose {
    friend typename Tag::type reach(Tag) { return Member; }
};
#define SID_REACH(Tag, Type, Member) \
    struct Tag {                     \
        using type = Type;           \
        friend type reach(Tag);      \
    };                               \
    template struct Expose<Tag, Member>
SID_REACH(SidNoise, reSIDfp::Noise SID::*, &SID::m_noise);
SID_REACH(NoiseWhite, uint32_t reSIDfp::Noise::*, &reSIDfp::Noise::m_wnoise);
SID_REACH(NoiseHighPass, int32_t reSIDfp::Noise::*, &reSIDfp::Noise::m_hpnoise);
SID_REACH(StateModel, reSIDfp::ChipModel reSIDfp::State::*, &reSIDfp::State::model);
SID_REACH(StateWaveforms, reSIDfp::CombinedWaveforms reSIDfp::State::*, &reSIDfp::State::cws);
SID_REACH(StateClock, double reSIDfp::State::*, &reSIDfp::State::clockFrequency);
SID_REACH(StateRate, double reSIDfp::State::*, &reSIDfp::State::samplingFrequency);
SID_REACH(StateMethod, reSIDfp::SamplingMethod reSIDfp::State::*, &reSIDfp::State::method);
SID_REACH(StateAccumulator, uint32_t (reSIDfp::State::*)[3], &reSIDfp::State::accumulator);
SID_REACH(StateRingMask, uint32_t (reSIDfp::State::*)[3], &reSIDfp::State::ring_msb_mask);
SID_REACH(StateWaveOutput, uint32_t (reSIDfp::State::*)[3], &reSIDfp::State::waveform_output);
SID_REACH(StateTriSaw, uint32_t (reSIDfp::State::*)[3], &reSIDfp::State::tri_saw_pipeline);
SID_REACH(StateAttack, uint8_t (reSIDfp::State::*)[3], &reSIDfp::State::attack);
SID_REACH(StateDecay, uint8_t (reSIDfp::State::*)[3], &reSIDfp::State::decay);
SID_REACH(StateRelease, uint8_t (reSIDfp::State::*)[3], &reSIDfp::State::release);
SID_REACH(StateVolume, uint8_t (reSIDfp::State::*)[2], &reSIDfp::State::vol);
SID_REACH(StateSampleIndex, int (reSIDfp::State::*)[2], &reSIDfp::State::tp_sampleIndex);
SID_REACH(StateSampleOffset, int (reSIDfp::State::*)[2], &reSIDfp::State::tp_sampleOffset);
SID_REACH(SidFilter6581, reSIDfp::Filter6581* const SID::*, &SID::filter6581);
SID_REACH(SidFilter8580, reSIDfp::Filter8580* const SID::*, &SID::filter8580);
SID_REACH(FilterCutoff, uint16_t reSIDfp::Filter::*, &reSIDfp::Filter::fc);
SID_REACH(StateCutoffByte, uint8_t (reSIDfp::State::*)[2], &reSIDfp::State::fc);
SID_REACH(StateCutoff6581, int32_t reSIDfp::State::*, &reSIDfp::State::zor_cachedSample);
SID_REACH(StateCutoff8580, int32_t reSIDfp::State::*, &reSIDfp::State::zor_outputValue);

alignas(8) uint8_t g_state[SID_STATE_MAX_BYTES];

// Whether every element of one of the State object's arrays is at most `limit`.
template <typename T, std::size_t N>
bool atMost(const T (&values)[N], T limit) {
    for (const T value : values) {
        if (value > limit) return false;
    }
    return true;
}

// Whether a SID's saved engine state keeps each field the engine uses as an index in the range the engine's own code
// keeps it in: a value out of it would write outside a resampler's ring or read outside a table.
bool engineIndicesFit(const reSIDfp::State& state) {
    if (!atMost(state.*reach(StateAccumulator{}), SID_ACCUMULATOR_MASK)) return false;
    if (!atMost(state.*reach(StateRingMask{}), SID_ACCUMULATOR_MASK)) return false;
    if (!atMost(state.*reach(StateWaveOutput{}), SID_WAVE_MASK)) return false;
    if (!atMost(state.*reach(StateTriSaw{}), SID_WAVE_MASK)) return false;
    if (!atMost(state.*reach(StateAttack{}), SID_NIBBLE_MASK)) return false;
    if (!atMost(state.*reach(StateDecay{}), SID_NIBBLE_MASK)) return false;
    if (!atMost(state.*reach(StateRelease{}), SID_NIBBLE_MASK)) return false;
    if (!atMost(state.*reach(StateVolume{}), SID_NIBBLE_MASK)) return false;
    for (const int index : state.*reach(StateSampleIndex{})) {
        if (index < 0 || index >= SID_RESAMPLER_RING) return false;
    }
    for (const int offset : state.*reach(StateSampleOffset{})) {
        if (offset < 0) return false;
    }
    return true;
}

// The engine's State object keeps each filter's cutoff in a byte (State.h), so the wrapper keeps it whole in the
// State's two fields of the zero-order resampler, which a SID that resamples never reads: the 6581's filter's in
// zor_cachedSample and the 8580's in zor_outputValue. Writes them into the saved State object at `at`.
void keepCutoffs(const SID& sid, uint8_t* at) {
    reSIDfp::State state{};
    std::memcpy(static_cast<void*>(&state), at, sizeof(state));
    state.*reach(StateCutoff6581{}) = (sid.*reach(SidFilter6581{}))->*reach(FilterCutoff{});
    state.*reach(StateCutoff8580{}) = (sid.*reach(SidFilter8580{}))->*reach(FilterCutoff{});
    std::memcpy(at, static_cast<const void*>(&state), sizeof(state));
}

// Gives each filter of `sid` the whole cutoff that keepCutoffs wrote into the State object at `at`.
void restoreCutoffs(SID& sid, const uint8_t* at) {
    reSIDfp::State state{};
    std::memcpy(static_cast<void*>(&state), at, sizeof(state));
    (sid.*reach(SidFilter6581{}))->*reach(FilterCutoff{}) = static_cast<uint16_t>(state.*reach(StateCutoff6581{}));
    (sid.*reach(SidFilter8580{}))->*reach(FilterCutoff{}) = static_cast<uint16_t>(state.*reach(StateCutoff8580{}));
}

// Whether each whole cutoff the wrapper keeps takes 11 bits and has the low byte the engine keeps.
bool cutoffsFit(const reSIDfp::State& state) {
    const int32_t whole[SID_FILTERS] = {state.*reach(StateCutoff6581{}), state.*reach(StateCutoff8580{})};
    for (int i = 0; i < SID_FILTERS; i++) {
        if (whole[i] < 0 || whole[i] > SID_CUTOFF_MASK) return false;
        if ((whole[i] & SID_CUTOFF_BYTE) != (state.*reach(StateCutoffByte{}))[i]) return false;
    }
    return true;
}

// A State field of an enumeration type, as the int that the checks below compare.
template <typename Tag>
int engineEnum(const reSIDfp::State& state) {
    return static_cast<int>(state.*reach(Tag{}));
}

// Whether a SID's saved engine state names a model, combined waveforms, a clock, a rate and a resampler that the
// wrapper sets up, which State::restoreState passes to setters that throw on any other value or build a resampler,
// and keeps its indices in range.
bool engineStateFits(const uint8_t* at, const StateHeader& header) {
    reSIDfp::State state{};
    std::memcpy(static_cast<void*>(&state), at, sizeof(state));
    const int model = engineEnum<StateModel>(state);
    const int waveforms = engineEnum<StateWaveforms>(state);
    if (model != reSIDfp::MOS6581 && model != reSIDfp::CSG8580) return false;
    if (waveforms != reSIDfp::AVERAGE && waveforms != reSIDfp::WEAK && waveforms != reSIDfp::STRONG) return false;
    if (engineEnum<StateMethod>(state) != reSIDfp::RESAMPLE) return false;
    if (state.*reach(StateClock{}) != header.clockHz || state.*reach(StateRate{}) != header.sampleRate) return false;
    return engineIndicesFit(state) && cutoffsFit(state);
}

}  // namespace

SID_EXPORT(sid_state_ptr) uint8_t* sid_state_ptr(void) { return g_state; }

SID_EXPORT(sid_state_save) int sid_state_save(void) {
    if (g_count == 0) return SID_ERR_NOT_READY;
    if (reSIDfp::State::size(*g_sid[0]) != SID_ENGINE_STATE_BYTES) __builtin_trap();
    const StateHeader header = {g_clockHz, g_sampleRate, static_cast<uint32_t>(g_count), SID_ENGINE_STATE_BYTES};
    std::memcpy(g_state, &header, sizeof(header));
    for (int i = 0; i < g_count; i++) {
        uint8_t* at = g_state + SID_STATE_HEADER_BYTES + i * SID_STATE_SID_BYTES;
        reSIDfp::State::saveState(*g_sid[i], reinterpret_cast<char*>(at), SID_ENGINE_STATE_BYTES);
        keepCutoffs(*g_sid[i], at);
        const reSIDfp::Noise& noise = g_sid[i]->*reach(SidNoise{});
        const StateTail tail = {noise.*reach(NoiseWhite{}), noise.*reach(NoiseHighPass{}), g_pan[i][0], g_pan[i][1]};
        std::memcpy(at + SID_ENGINE_STATE_BYTES, &tail, sizeof(tail));
    }
    return SID_STATE_HEADER_BYTES + g_count * SID_STATE_SID_BYTES;
}

SID_EXPORT(sid_state_load) int sid_state_load(int bytes) {
    StateHeader header;
    std::memcpy(&header, g_state, sizeof(header));
    if (!within(header.clockHz, SID_CLOCK_MIN, SID_CLOCK_MAX)) return SID_ERR_ARGUMENT;
    if (!within(header.sampleRate, SID_RATE_MIN, SID_RATE_MAX)) return SID_ERR_ARGUMENT;
    if (header.count < 1 || header.count > static_cast<uint32_t>(SID_MAX)) return SID_ERR_ARGUMENT;
    if (header.engineBytes != static_cast<uint32_t>(SID_ENGINE_STATE_BYTES)) return SID_ERR_ARGUMENT;
    const int count = static_cast<int>(header.count);
    if (bytes != SID_STATE_HEADER_BYTES + count * SID_STATE_SID_BYTES) return SID_ERR_ARGUMENT;
    StateTail tails[SID_MAX];
    for (int i = 0; i < count; i++) {
        const uint8_t* at = g_state + SID_STATE_HEADER_BYTES + i * SID_STATE_SID_BYTES;
        if (!engineStateFits(at, header)) return SID_ERR_ARGUMENT;
        std::memcpy(&tails[i], at + SID_ENGINE_STATE_BYTES, sizeof(StateTail));
        if (!within(tails[i].panLeft, 0.0, 1.0) || !within(tails[i].panRight, 0.0, 1.0)) return SID_ERR_ARGUMENT;
    }
    create(header.clockHz, header.sampleRate, count);
    for (int i = 0; i < count; i++) {
        uint8_t* at = g_state + SID_STATE_HEADER_BYTES + i * SID_STATE_SID_BYTES;
        reSIDfp::State::restoreState(*g_sid[i], reinterpret_cast<char*>(at), SID_ENGINE_STATE_BYTES);
        restoreCutoffs(*g_sid[i], at);
        reSIDfp::Noise& noise = g_sid[i]->*reach(SidNoise{});
        noise.*reach(NoiseWhite{}) = tails[i].noiseWhite;
        noise.*reach(NoiseHighPass{}) = tails[i].noiseHighPass;
        g_pan[i][0] = tails[i].panLeft;
        g_pan[i][1] = tails[i].panRight;
    }
    return 0;
}
