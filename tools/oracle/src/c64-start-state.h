// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The start state of the oracle's runner in scope `c64`: docs/designs/emulator-design.md sections 11.1 to 11.3. It
// accepts what packages/core/src/headless/c64-start-state.ts accepts and rejects what it rejects, field by field, in
// the same order and with the same messages.

#pragma once

#include "start-state.h"

#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <stdexcept>
#include <string>
#include <vector>

struct C64Event
{
    std::uint64_t cycle;
    bool reset;       // a reset; otherwise the keyboard matrix
    std::uint32_t lo; // bits 0 to 31 of the matrix, bit PA * 8 + PB
    std::uint32_t hi; // bits 32 to 63
};

struct C64StartState
{
    bool envRoms; // Commodore's ROMs from the folder C64_ROMS names; otherwise the Open ROMs
    bool hasRam;
    std::vector<std::uint8_t> ram;     // 65,536 bytes when hasRam
    std::vector<Injection> injections; // sorted by cycle, the file's order within a cycle
    std::vector<C64Event> events;      // the same
    std::uint64_t stopCycles;
};

namespace c64_start_state_detail
{

using start_state_detail::AN_ARRAY;
using start_state_detail::AN_OBJECT;
using start_state_detail::CYCLE_RANGE;
using start_state_detail::fail;
using start_state_detail::isCycle;
using start_state_detail::isIntegerIn;
using start_state_detail::Json;
using start_state_detail::member;

constexpr std::int64_t WORD_MAX = 4294967295;

inline bool isString(const Json *value, const char *text)
{
    return value != nullptr && value->is_string() && value->get<std::string>() == text;
}

inline C64Event parseC64Event(const Json &raw, std::size_t index)
{
    const std::string name = "events[" + std::to_string(index) + "]";
    if (!raw.is_object())
        fail(name, AN_OBJECT);
    std::uint64_t cycle = 0;
    const Json *c = member(raw, "cycle");
    if (c == nullptr || !isCycle(*c, cycle))
        fail(name + ".cycle", CYCLE_RANGE);
    const Json *t = member(raw, "type");
    if (isString(t, "reset"))
        return C64Event{cycle, true, 0, 0};
    if (!isString(t, "keys"))
        fail(name + ".type", "must be \"keys\" or \"reset\"");
    const Json *w = member(raw, "words");
    std::int64_t words[3] = {0, 0, 0};
    bool ok = w != nullptr && w->is_array() && w->size() == 3;
    for (std::size_t i = 0; ok && i < 3; i++)
        ok = isIntegerIn((*w)[i], 0, WORD_MAX, words[i]);
    if (!ok)
        fail(name + ".words", "must be an array of three integers from 0 to " + std::to_string(WORD_MAX));
    if (words[2] != 0)
        fail(name + ".words[2]", "must be 0");
    return C64Event{cycle, false, static_cast<std::uint32_t>(words[0]), static_cast<std::uint32_t>(words[1])};
}

} // namespace c64_start_state_detail

// The root's "scope" when it is a string, else ""; the caller picks the parser from it.
inline std::string startScope(const std::string &text)
{
    try
    {
        const start_state_detail::Json root = start_state_detail::Json::parse(text);
        if (root.is_object())
        {
            const start_state_detail::Json *scope = start_state_detail::member(root, "scope");
            if (scope != nullptr && scope->is_string())
                return scope->get<std::string>();
        }
    }
    catch (const std::exception &)
    {
        // Not JSON: the parser the caller picks reports it.
    }
    return "";
}

// Throws std::runtime_error("start state: <field>: <problem>").
inline C64StartState parseC64StartState(const std::string &text, const std::filesystem::path &folder)
{
    using namespace c64_start_state_detail;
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
    if (!isString(member(root, "scope"), "c64"))
        fail("scope", "must be \"c64\"");
    if (!isString(member(root, "model"), "6569"))
        fail("model", "must be \"6569\"");
    if (const Json *cia = member(root, "cia"))
    {
        if (!isString(cia, "6526"))
            fail("cia", "must be \"6526\"");
    }
    if (const Json *sid = member(root, "sid"))
    {
        if (!isString(sid, "6581"))
            fail("sid", "must be \"6581\"");
    }
    const Json *roms = member(root, "roms");
    const bool envRoms = isString(roms, "env");
    if (!envRoms && !isString(roms, "open-roms"))
        fail("roms", "must be \"open-roms\" or \"env\"");
    const char *names[6] = {"bus", "cpu", "vic", "cia1", "cia2", "port"};
    const Json *columns = member(root, "columns");
    bool columnsOk = columns != nullptr && columns->is_array() && columns->size() == 6;
    for (std::size_t i = 0; columnsOk && i < 6; i++)
        columnsOk = (*columns)[i].is_string() && (*columns)[i].get<std::string>() == names[i];
    if (!columnsOk)
        fail("columns", "must be [\"bus\", \"cpu\", \"vic\", \"cia1\", \"cia2\", \"port\"]");

    C64StartState state{};
    state.envRoms = envRoms;
    if (const Json *ram = member(root, "ram"))
    {
        if (ram->is_object() && member(*ram, "file") != nullptr)
            fail("ram", "must be the \"blocks\" pattern");
        state.ram = start_state_detail::parseRam(ram, folder);
        state.hasRam = true;
    }
    if (const Json *inject = member(root, "inject"))
    {
        if (!inject->is_array())
            fail("inject", AN_ARRAY);
        std::size_t i = 0;
        for (const Json &entry : *inject)
            state.injections.push_back(start_state_detail::parseInjection(entry, i++, folder));
    }
    if (const Json *events = member(root, "events"))
    {
        if (!events->is_array())
            fail("events", AN_ARRAY);
        std::size_t i = 0;
        for (const Json &entry : *events)
            state.events.push_back(parseC64Event(entry, i++));
    }
    const Json *stop = member(root, "stop");
    if (stop == nullptr || !stop->is_object())
        fail("stop", AN_OBJECT);
    std::int64_t cycles = 0;
    const Json *cyclesValue = member(*stop, "cycles");
    if (cyclesValue == nullptr || !isIntegerIn(*cyclesValue, 1, start_state_detail::MAX_CYCLE, cycles))
        fail("stop.cycles", "must be a safe integer, 1 or more");
    if (const Json *debugCart = member(*stop, "debugCart"))
    {
        if (!debugCart->is_boolean() || debugCart->get<bool>())
            fail("stop.debugCart", "must be absent or false");
    }
    state.stopCycles = static_cast<std::uint64_t>(cycles);
    std::stable_sort(state.injections.begin(), state.injections.end(),
                     [](const Injection &a, const Injection &b) { return a.cycle < b.cycle; });
    std::stable_sort(state.events.begin(), state.events.end(),
                     [](const C64Event &a, const C64Event &b) { return a.cycle < b.cycle; });
    return state;
}
