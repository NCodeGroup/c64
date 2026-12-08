// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The start state of the oracle's runner in scope `cpu`: docs/designs/emulator-design.md section 11.3. It accepts what
// packages/core/src/headless/start-state.ts accepts and rejects what it rejects, field by field, in the same order.

#pragma once

#include "json.h"

#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <stdexcept>
#include <string>
#include <vector>

struct Injection
{
    std::uint64_t cycle;
    std::uint16_t address;
    std::vector<std::uint8_t> bytes;
};

struct LineEvent
{
    std::uint64_t cycle;
    bool nmi;
    bool asserted;
};

struct StartState
{
    std::vector<std::uint8_t> ram;     // 65,536 bytes: the pattern or the image, then the vector
    std::vector<Injection> injections; // sorted by cycle, the file's order within a cycle
    std::vector<LineEvent> lineEvents; // the same
    std::uint64_t stopCycles;
    bool pcLoop;
};

namespace start_state_detail
{

using Json = nlohmann::json;

constexpr std::int64_t RAM_SIZE = 65536;
constexpr std::int64_t MAX_CYCLE = 9007199254740991;

[[noreturn]] inline void fail(const std::string &field, const std::string &problem)
{
    throw std::runtime_error("start state: " + field + ": " + problem);
}

inline bool isIntegerIn(const Json &value, std::int64_t min, std::int64_t max, std::int64_t &out)
{
    if (!value.is_number_integer())
        return false;
    if (value.is_number_unsigned())
    {
        const std::uint64_t u = value.get<std::uint64_t>();
        if (u > static_cast<std::uint64_t>(INT64_MAX))
            return false;
        out = static_cast<std::int64_t>(u);
    }
    else
        out = value.get<std::int64_t>();
    return out >= min && out <= max;
}

inline bool isCycle(const Json &value, std::uint64_t &out)
{
    std::int64_t v = 0;
    if (!isIntegerIn(value, 0, MAX_CYCLE, v))
        return false;
    out = static_cast<std::uint64_t>(v);
    return true;
}

inline const Json *member(const Json &object, const char *key)
{
    const auto it = object.find(key);
    return it == object.end() ? nullptr : &*it;
}

inline std::vector<std::uint8_t> load(const std::filesystem::path &folder, const std::string &name)
{
    const std::filesystem::path path = folder / std::filesystem::u8path(name);
    std::ifstream file(path, std::ios::binary);
    if (!file)
        throw std::runtime_error("start state: cannot read " + path.string());
    std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    if (file.bad())
        throw std::runtime_error("start state: cannot read " + path.string());
    return bytes;
}

inline const char *RAM_SHAPE = "must be an object with exactly one of \"pattern\" and \"file\"";
inline const char *INJECT_SHAPE = "must be an object with exactly one of \"file\" and \"bytes\"";
inline const char *CYCLE_RANGE = "must be a safe integer, 0 or more";
inline const char *BYTE_RANGE = "must be an integer from 0 to 255";
inline const char *ADDRESS_RANGE = "must be an integer from 0 to 65535";
inline const char *NON_EMPTY_STRING = "must be a non-empty string";
inline const char *AN_OBJECT = "must be an object";
inline const char *AN_ARRAY = "must be an array";
inline const char *A_BOOLEAN = "must be a boolean";

inline std::vector<std::uint8_t> parseRam(const Json *raw, const std::filesystem::path &folder)
{
    if (raw == nullptr || !raw->is_object())
        fail("ram", RAM_SHAPE);
    const Json *pattern = member(*raw, "pattern");
    const Json *file = member(*raw, "file");
    if ((pattern != nullptr) == (file != nullptr))
        fail("ram", RAM_SHAPE);
    std::vector<std::uint8_t> ram(RAM_SIZE, 0);
    if (pattern != nullptr)
    {
        if (!pattern->is_string() || pattern->get<std::string>() != "blocks")
            fail("ram.pattern", "must be \"blocks\"");
        std::int64_t period = 0, first = 0, second = 0;
        const Json *p = member(*raw, "period");
        if (p == nullptr || !isIntegerIn(*p, 2, RAM_SIZE, period) || period % 2 != 0)
            fail("ram.period", "must be an even integer from 2 to 65536");
        const Json *f = member(*raw, "first");
        if (f == nullptr || !isIntegerIn(*f, 0, 255, first))
            fail("ram.first", BYTE_RANGE);
        const Json *s = member(*raw, "second");
        if (s == nullptr || !isIntegerIn(*s, 0, 255, second))
            fail("ram.second", BYTE_RANGE);
        for (std::int64_t i = 0; i < RAM_SIZE; i++)
            ram[static_cast<std::size_t>(i)] = static_cast<std::uint8_t>(i % period < period / 2 ? first : second);
        return ram;
    }
    if (!file->is_string() || file->get<std::string>().empty())
        fail("ram.file", NON_EMPTY_STRING);
    const std::vector<std::uint8_t> image = load(folder, file->get<std::string>());
    if (image.empty() || image.size() > static_cast<std::size_t>(RAM_SIZE))
        fail("ram.file", "must hold 1 to 65536 bytes");
    std::copy(image.begin(), image.end(), ram.begin());
    return ram;
}

inline Injection parseInjection(const Json &raw, std::size_t index, const std::filesystem::path &folder)
{
    const std::string name = "inject[" + std::to_string(index) + "]";
    if (!raw.is_object())
        fail(name, INJECT_SHAPE);
    const Json *file = member(raw, "file");
    const Json *list = member(raw, "bytes");
    if ((file != nullptr) == (list != nullptr))
        fail(name, INJECT_SHAPE);
    std::uint64_t cycle = 0;
    const Json *c = member(raw, "cycle");
    if (c == nullptr || !isCycle(*c, cycle))
        fail(name + ".cycle", CYCLE_RANGE);
    std::int64_t address = 0;
    const Json *a = member(raw, "address");
    if (a == nullptr || !isIntegerIn(*a, 0, 65535, address))
        fail(name + ".address", ADDRESS_RANGE);
    std::vector<std::uint8_t> bytes;
    if (file != nullptr)
    {
        if (!file->is_string() || file->get<std::string>().empty())
            fail(name + ".file", NON_EMPTY_STRING);
        const std::vector<std::uint8_t> image = load(folder, file->get<std::string>());
        if (image.empty())
            fail(name + ".file", "must hold at least 1 byte");
        std::int64_t skip = 0;
        if (const Json *s = member(raw, "skip"))
        {
            if (!isIntegerIn(*s, 0, static_cast<std::int64_t>(image.size()) - 1, skip))
                fail(name + ".skip", "must be an integer from 0 to the file's length minus 1");
        }
        bytes.assign(image.begin() + skip, image.end());
    }
    else
    {
        if (!list->is_array() || list->empty())
            fail(name + ".bytes", "must be a non-empty array of integers from 0 to 255");
        for (const Json &item : *list)
        {
            std::int64_t b = 0;
            if (!isIntegerIn(item, 0, 255, b))
                fail(name + ".bytes", "must be a non-empty array of integers from 0 to 255");
            bytes.push_back(static_cast<std::uint8_t>(b));
        }
    }
    if (address + static_cast<std::int64_t>(bytes.size()) > RAM_SIZE)
        fail(name, "runs past $FFFF");
    return Injection{cycle, static_cast<std::uint16_t>(address), std::move(bytes)};
}

inline LineEvent parseLineEvent(const Json &raw, std::size_t index)
{
    const std::string name = "events[" + std::to_string(index) + "]";
    if (!raw.is_object())
        fail(name, AN_OBJECT);
    std::uint64_t cycle = 0;
    const Json *c = member(raw, "cycle");
    if (c == nullptr || !isCycle(*c, cycle))
        fail(name + ".cycle", CYCLE_RANGE);
    const Json *t = member(raw, "type");
    if (t == nullptr || !t->is_string() || (t->get<std::string>() != "irq" && t->get<std::string>() != "nmi"))
        fail(name + ".type", "must be \"irq\" or \"nmi\"");
    const Json *s = member(raw, "asserted");
    if (s == nullptr || !s->is_boolean())
        fail(name + ".asserted", A_BOOLEAN);
    return LineEvent{cycle, t->get<std::string>() == "nmi", s->get<bool>()};
}

} // namespace start_state_detail

// Throws std::runtime_error("start state: <field>: <problem>").
inline StartState parseStartState(const std::string &text, const std::filesystem::path &folder)
{
    using namespace start_state_detail;
    Json root;
    try
    {
        root = Json::parse(text);
    }
    catch (const std::exception &error)
    {
        fail("JSON", error.what());
    }
    if (!root.is_object())
        fail("(root)", AN_OBJECT);
    std::int64_t v = 0;
    const Json *version = member(root, "v");
    if (version == nullptr || !version->is_number() || !isIntegerIn(*version, 1, 1, v))
        fail("v", "must be 1");
    const Json *scope = member(root, "scope");
    if (scope == nullptr || !scope->is_string() || scope->get<std::string>() != "cpu")
        fail("scope", "must be \"cpu\"");
    const Json *columns = member(root, "columns");
    if (columns == nullptr || !columns->is_array() || columns->size() != 2 || !(*columns)[0].is_string() ||
        !(*columns)[1].is_string() || (*columns)[0].get<std::string>() != "bus" ||
        (*columns)[1].get<std::string>() != "cpu")
        fail("columns", "must be [\"bus\", \"cpu\"]");

    StartState state;
    state.ram = parseRam(member(root, "ram"), folder);
    if (const Json *vector = member(root, "vector"))
    {
        std::int64_t address = 0;
        if (!isIntegerIn(*vector, 0, 65535, address))
            fail("vector", ADDRESS_RANGE);
        state.ram[0xfffc] = static_cast<std::uint8_t>(address & 0xff);
        state.ram[0xfffd] = static_cast<std::uint8_t>(address >> 8);
    }
    if (const Json *inject = member(root, "inject"))
    {
        if (!inject->is_array())
            fail("inject", AN_ARRAY);
        std::size_t i = 0;
        for (const Json &entry : *inject)
            state.injections.push_back(parseInjection(entry, i++, folder));
    }
    if (const Json *events = member(root, "events"))
    {
        if (!events->is_array())
            fail("events", AN_ARRAY);
        std::size_t i = 0;
        for (const Json &entry : *events)
            state.lineEvents.push_back(parseLineEvent(entry, i++));
    }
    const Json *stop = member(root, "stop");
    if (stop == nullptr || !stop->is_object())
        fail("stop", AN_OBJECT);
    std::int64_t cycles = 0;
    const Json *cyclesValue = member(*stop, "cycles");
    if (cyclesValue == nullptr || !isIntegerIn(*cyclesValue, 1, MAX_CYCLE, cycles))
        fail("stop.cycles", "must be a safe integer, 1 or more");
    state.pcLoop = false;
    if (const Json *pcLoop = member(*stop, "pcLoop"))
    {
        if (!pcLoop->is_boolean())
            fail("stop.pcLoop", A_BOOLEAN);
        state.pcLoop = pcLoop->get<bool>();
    }
    state.stopCycles = static_cast<std::uint64_t>(cycles);
    std::stable_sort(state.injections.begin(), state.injections.end(),
                     [](const Injection &a, const Injection &b) { return a.cycle < b.cycle; });
    std::stable_sort(state.lineEvents.begin(), state.lineEvents.end(),
                     [](const LineEvent &a, const LineEvent &b) { return a.cycle < b.cycle; });
    return state;
}
