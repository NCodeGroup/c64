// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Scope `c64` of the oracle's runner: the whole VirtualC64 machine stepped one cycle at a time and written as the trace
// of docs/designs/emulator-design.md, sections 11.1 to 11.3. The CPU is held through RDY for the reset sequence, whose
// steps the runner counts and whose vector reads it writes itself, a cycle in which the VIC-II pulls BA running no
// step; the patch tools/oracle/patches/0002-whole-machine-step.patch taps the CPU's bus access. It is also held from
// a PLA's third cycle that falls under RDY low until the cycle the chip's dummy stack read runs in (ADR-1026).

#pragma once

#include "vcconfig.h"
#include "Emulator.h"
#include "C64.h"

#include "c64-frame.h"
#include "c64-roms.h"
#include "c64-start-state.h"

#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <memory>
#include <string>
#include <utility>
#include <vector>

using namespace vc64;

namespace c64_scope_detail
{

constexpr u8 RUNNER_RDY = 0x80;
// The cycles of the reset sequence before the read of $FFFC, written as x lines (docs/designs/cpu.md, section
// 6.5); its twin is RESET_CYCLES_BEFORE_VECTOR in packages/core/src/cpu/cpu-states.ts.
constexpr std::uint64_t RESET_CYCLES_BEFORE_VECTOR = 5;
// The stack pointer's steps down in the reset sequence, whose pushes are suppressed (docs/designs/cpu.md, section 6.5).
constexpr u8 RESET_STACK_STEPS = 3;
// The two reads of the reset vector, which the runner writes itself while it holds the CPU.
constexpr std::uint64_t VECTOR_READS = 2;
constexpr u16 RESET_VECTOR = 0xFFFC;
// The I flag in the status register, which the reset sequence sets (docs/designs/cpu.md, section 6.5).
constexpr u8 FLAG_I = 0x04;
// What PLA's third cycle adds to the stack pointer (docs/references/6510-cpu.md, 64doc's stack table).
constexpr u8 PLA_STACK_STEP = 1;
// Where each image of Commodore's ROMs goes in VirtualC64's ROM array, which holds each image at its own address
// (docs/references/virtualc64-memory.md; docs/references/c64-memory-map.md).
constexpr std::size_t BASIC_START = 0xA000;
constexpr std::size_t CHARGEN_START = 0xD000;
constexpr std::size_t KERNAL_START = 0xE000;

// The lines of cycles in which the CPU is held wait for the address of the next line that is not held.
class HeldLines
{
public:
    explicit HeldLines(std::FILE *file) : out(file) {}

    void hold(unsigned long long cycle, const std::string &rest) { held.emplace_back(cycle, rest); }

    void release(const char *addr)
    {
        for (const auto &line : held)
            std::fprintf(out, "%llu b h %s%s\n", line.first, addr, line.second.c_str());
        held.clear();
    }

private:
    std::FILE *out;
    std::vector<std::pair<unsigned long long, std::string>> held;
};

inline std::string tail(C64 &c64, u8 lineCycle)
{
    char text[160];
    const unsigned raster = ((c64.vic.spypeek(0x11) & 0x80) << 1) | c64.vic.spypeek(0x12);
    int n = std::snprintf(text, sizeof text, " v %03x %02x %02x", raster, static_cast<unsigned>(lineCycle),
                          static_cast<unsigned>(c64.vic.spypeek(0x19)));
    const CIA *chips[2] = {&c64.cia1, &c64.cia2};
    for (int i = 0; i < 2; i++)
    {
        const CIA &cia = *chips[i];
        n += std::snprintf(text + n, sizeof text - static_cast<std::size_t>(n), " %d %02x%02x %02x%02x %02x %02x %02x",
                           i + 1, static_cast<unsigned>(cia.spypeek(5)), static_cast<unsigned>(cia.spypeek(4)),
                           static_cast<unsigned>(cia.spypeek(7)), static_cast<unsigned>(cia.spypeek(6)),
                           static_cast<unsigned>(cia.spypeek(0xd)), static_cast<unsigned>(cia.spypeek(0xe)),
                           static_cast<unsigned>(cia.spypeek(0xf)));
    }
    std::snprintf(text + n, sizeof text - static_cast<std::size_t>(n), " p %02x %02x",
                  static_cast<unsigned>(c64.cpu.readPortDir()), static_cast<unsigned>(c64.cpu.readPort()));
    return text;
}

} // namespace c64_scope_detail

// Runs the start state on roms, or on the Open ROMs where roms is null, and writes the lines after the header.
inline void runC64Scope(const C64StartState &state, const C64Roms *roms, std::FILE *out, std::FILE *frameOut)
{
    using namespace c64_scope_detail;

    auto emulator = std::make_unique<Emulator>();
    auto c64 = std::make_unique<C64>(*emulator, 0);
    static_cast<CoreComponent &>(*c64).initialize();
    c64->resetConfig();
    c64->vic.setOption(Opt::VICII_REVISION, (i64)VICIIRev::PAL_6569_R3);
    if (roms == nullptr)
        c64->installOpenRoms();
    else
    {
        std::copy(roms->basic.begin(), roms->basic.end(), c64->mem.rom + BASIC_START);
        std::copy(roms->chargen.begin(), roms->chargen.end(), c64->mem.rom + CHARGEN_START);
        std::copy(roms->kernal.begin(), roms->kernal.end(), c64->mem.rom + KERNAL_START);
    }
    c64->powerOn();
    if (state.hasRam)
    {
        for (std::size_t i = 0; i < 65536 && i < state.ram.size(); i++)
            c64->mem.ram[i] = state.ram[i];
    }

    CPU &cpu = c64->cpu;
    cpu.reg.sp = 0xFD;
    cpu.pullDownRdyLine(RUNNER_RDY);
    // The steps of the reset sequence the CPU has still to run, the vector reads last; power-on leaves those two.
    std::uint64_t resetSteps = VECTOR_READS;
    bool resetHold = true; // the runner's RDY bit is down for the reset sequence
    bool plaOwed = false; // Peddle ran PLA's third cycle under RDY low, and the runner holds it in its place

    HeldLines held(out);
    std::size_t nextInjection = 0;
    std::size_t nextEvent = 0;

    for (std::uint64_t c = 0; c < state.stopCycles; c++)
    {
        while (nextInjection < state.injections.size() && state.injections[nextInjection].cycle == c)
        {
            const Injection &injection = state.injections[nextInjection++];
            for (std::size_t i = 0; i < injection.bytes.size(); i++)
                c64->mem.ram[injection.address + i] = injection.bytes[i];
        }
        while (nextEvent < state.events.size() && state.events[nextEvent].cycle == c)
        {
            const C64Event &event = state.events[nextEvent++];
            if (!event.reset)
            {
                c64->keyboard.releaseAll();
                for (int n = 0; n < 64; n++)
                {
                    const std::uint32_t word = n < 32 ? event.lo : event.hi;
                    if ((word >> (n % 32)) & 1)
                        c64->keyboard.press(C64Key(n / 8, n % 8));
                }
                continue;
            }
            const u8 a = cpu.reg.a, x = cpu.reg.x, y = cpu.reg.y, s = cpu.reg.sp, p = cpu.getP();
            // The soft reset zeroes the CPU's line masks and leaves the VIC-II as it is, and the VIC-II moves a line
            // only when its BA value changes or an interrupt update is due (docs/references/virtualc64.md,
            // docs/references/virtualc64-vicii.md), so the runner pulls the VIC-II's bits again as they were. The
            // CIAs' bits stay clear: the reset releases their interrupts (docs/references/virtualc64-cia.md).
            const u8 vicIrq = cpu.getIrqLine() & INTSRC_VIC;
            const u8 vicRdy = cpu.getRdyLine() & INTSRC_VIC;
            c64->softReset();
            cpu.reg.a = a;
            cpu.reg.x = x;
            cpu.reg.y = y;
            cpu.reg.sp = static_cast<u8>(s - RESET_STACK_STEPS);
            cpu.setP(p | FLAG_I);
            cpu.oracle.jammed = false;
            if (vicIrq)
                cpu.pullDownIrqLine(INTSRC_VIC);
            if (vicRdy)
                cpu.pullDownRdyLine(INTSRC_VIC);
            cpu.pullDownRdyLine(RUNNER_RDY);
            resetSteps = RESET_CYCLES_BEFORE_VECTOR + VECTOR_READS;
            resetHold = true;
            plaOwed = false;
        }
        if (resetHold && resetSteps == 0)
        {
            cpu.releaseRdyLine(RUNNER_RDY);
            resetHold = false;
        }

        cpu.oracle.access = false;
        cpu.oracle.willTrigger = false;
        cpu.oracle.armed = true;
        const u8 lineCycle = c64->rasterCycle;
        const u8 ra = cpu.reg.a, rx = cpu.reg.x, ry = cpu.reg.y, rs = cpu.reg.sp, rp = cpu.getP() | 0x30;
        c64->oracleCycle();
        cpu.oracle.armed = false;
        if (cpu.oracle.jammed)
            cpu.pullDownRdyLine(RUNNER_RDY);
        // Peddle's PLA_2 makes no access, so RDY does not hold it (docs/references/peddle.md): under RDY low it is the
        // one step that makes no access and raises the stack pointer. The chip reads the stack in that cycle and is
        // held (docs/designs/cpu.md, section 7), so the runner keeps RDY low until the first cycle after which no
        // other source holds it. Peddle made no access in that cycle either, which stands for the dummy read and is
        // written as an n line below (ADR-1026).
        if (plaOwed && (cpu.getRdyLine() & ~RUNNER_RDY) == 0)
        {
            plaOwed = false;
            cpu.releaseRdyLine(RUNNER_RDY);
        }
        else if (!plaOwed && !cpu.oracle.jammed && !cpu.oracle.access && cpu.getRdyLine() != 0 &&
                 cpu.reg.sp == static_cast<u8>(rs + PLA_STACK_STEP))
        {
            plaOwed = true;
            cpu.pullDownRdyLine(RUNNER_RDY);
        }
        // RDY holds a step of the reset sequence as it holds any read (docs/designs/cpu.md, section 6.5).
        const bool vicHolds = (cpu.getRdyLine() & ~RUNNER_RDY) != 0;

        const unsigned lines = (cpu.getIrqLine() ? 1u : 0u) | (cpu.getNmiLine() ? 2u : 0u) |
                               (c64->vic.baLine.current() ? 4u : 0u) | (c64->vic.baLine.delayed() ? 8u : 0u);
        const std::string rest = tail(*c64, lineCycle);
        const unsigned long long cycle = c;
        char text[96];

        if (resetSteps > VECTOR_READS)
        {
            held.release("----");
            std::fprintf(out, "%llu b x ---- -- %02x%s\n", cycle, lines, rest.c_str());
            if (!vicHolds)
                resetSteps--;
        }
        else if (resetSteps > 0 && vicHolds)
        {
            std::snprintf(text, sizeof text, " -- %02x", lines);
            held.hold(cycle, std::string(text) + rest);
        }
        else if (resetSteps > 0)
        {
            const u16 addr = static_cast<u16>(RESET_VECTOR + (VECTOR_READS - resetSteps));
            const unsigned value = c64->mem.spypeek(addr);
            std::snprintf(text, sizeof text, "%04x", static_cast<unsigned>(addr));
            held.release(text);
            std::fprintf(out, "%llu b r %s %02x %02x%s\n", cycle, text, value, lines, rest.c_str());
            if (--resetSteps == 0)
            {
                const u16 vector = static_cast<u16>(c64->mem.spypeek(RESET_VECTOR) |
                                                    (c64->mem.spypeek(static_cast<u16>(RESET_VECTOR + 1)) << 8));
                cpu.reg.pc = cpu.reg.pc0 = vector;
            }
        }
        else if (cpu.oracle.jammed)
        {
            held.release("ffff");
            std::fprintf(out, "%llu b j ffff -- %02x%s\n", cycle, lines, rest.c_str());
        }
        else if (!cpu.oracle.access)
        {
            if (cpu.getRdyLine() != 0)
            {
                std::snprintf(text, sizeof text, " -- %02x", lines);
                held.hold(cycle, std::string(text) + rest);
            }
            else
            {
                held.release("----");
                std::fprintf(out, "%llu b n ---- -- %02x%s\n", cycle, lines, rest.c_str());
            }
        }
        else
        {
            std::snprintf(text, sizeof text, "%04x", static_cast<unsigned>(cpu.oracle.addr));
            held.release(text);
            std::fprintf(out, "%llu b %c %04x %02x %02x", cycle, cpu.oracle.kind,
                         static_cast<unsigned>(cpu.oracle.addr), static_cast<unsigned>(cpu.oracle.data), lines);
            if (cpu.oracle.kind == 's')
            {
                std::fprintf(out, " c %04x %02x %02x %02x %02x %02x", static_cast<unsigned>(cpu.oracle.addr),
                             static_cast<unsigned>(ra), static_cast<unsigned>(rx), static_cast<unsigned>(ry),
                             static_cast<unsigned>(rs), static_cast<unsigned>(rp));
            }
            std::fprintf(out, "%s\n", rest.c_str());
        }
    }
    held.release("----");
    if (frameOut != nullptr)
        writeC64Frame(*c64, frameOut);
}
