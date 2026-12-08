// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Scope `cpu` of the oracle's runner: Peddle over 64 KB of RAM, written as the trace of docs/designs/emulator-design.md,
// sections 11.1 to 11.3. The adjustments are the three of docs/designs/cpu.md section 11.

#pragma once

#include "vcconfig.h"
#include "Emulator.h"
#include "C64.h"
#include "Peddle.h"

#include "start-state.h"

#include <cstdint>
#include <cstdio>
#include <memory>

using namespace vc64;
using namespace vc64::peddle;

class OracleCpu final : public Peddle
{
public:
    u8 ram[65536];
    bool willTrigger = false, jammed = false, haveAccess = false;
    char kind = 'r';
    u16 addr = 0;
    u8 data = 0;
    u8 ra = 0, rx = 0, ry = 0, rs = 0, rp = 0; // the registers at the last opcode fetch

    explicit OracleCpu(C64 &board) : Peddle(board) {}

    Descriptions descriptions = {{.type = Class::CPU, .name = "Oracle", .description = "Oracle CPU", .shell = "oracle"}};
    Options options = {};
    template <class T> void serialize(T &) {}
    SERIALIZERS(serialize);
    const Descriptions &getDescriptions() const override { return descriptions; }
    const Options &getOptions() const override { return options; }
    i64 getFallback(Opt) const override { return 0; }

    u8 read(u16 a) override
    {
        const u8 v = ram[a];
        kind = (inFetchPhase() && !willTrigger) ? 's' : 'r';
        addr = a;
        data = v;
        haveAccess = true;
        if (kind == 's')
        {
            ra = reg.a;
            rx = reg.x;
            ry = reg.y;
            rs = reg.sp;
            rp = getP() | 0x30;
        }
        return v;
    }

    void write(u16 a, u8 v) override
    {
        ram[a] = v;
        kind = 'w';
        addr = a;
        data = v;
        haveAccess = true;
    }

    u8 readDasm(u16 a) const override { return ram[a]; }
    void cpuDidJam() override { jammed = true; }
    void irqWillTrigger() override { willTrigger = true; }
    void nmiWillTrigger() override { willTrigger = true; }
};

// Runs the start state and writes the lines after the header; returns true when pcLoop stopped the run.
inline bool runCpuScope(const StartState &start, std::FILE *out)
{
    auto emulator = std::make_unique<Emulator>();
    auto board = std::make_unique<C64>(*emulator, 0);
    auto cpu = std::make_unique<OracleCpu>(*board);

    cpu->setModel(CPURevision::MOS_6502);
    for (std::size_t i = 0; i < 65536 && i < start.ram.size(); i++)
        cpu->ram[i] = start.ram[i];
    cpu->reset();
    cpu->reg.sp = 0xFD;

    std::size_t nextInjection = 0;
    std::size_t nextEvent = 0;
    std::uint8_t lo = 0;
    std::uint16_t lastFetch = 0;
    bool haveFetch = false;

    for (std::uint64_t c = 0; c < start.stopCycles; c++)
    {
        cpu->clock = static_cast<i64>(c + 1);

        while (nextInjection < start.injections.size() && start.injections[nextInjection].cycle == c)
        {
            const Injection &injection = start.injections[nextInjection++];
            for (std::size_t i = 0; i < injection.bytes.size(); i++)
                cpu->ram[injection.address + i] = injection.bytes[i];
        }
        while (nextEvent < start.lineEvents.size() && start.lineEvents[nextEvent].cycle == c)
        {
            const LineEvent &event = start.lineEvents[nextEvent++];
            if (event.nmi)
            {
                if (event.asserted)
                    cpu->pullDownNmiLine(1);
                else
                    cpu->releaseNmiLine(1);
            }
            else
            {
                if (event.asserted)
                    cpu->pullDownIrqLine(1);
                else
                    cpu->releaseIrqLine(1);
            }
        }

        const unsigned lines = (cpu->getIrqLine() ? 1u : 0u) | (cpu->getNmiLine() ? 2u : 0u);

        if (c == 0)
        {
            lo = cpu->ram[0xFFFC];
            std::fprintf(out, "0 b r fffc %02x %02x\n", static_cast<unsigned>(lo), lines);
            continue;
        }
        if (c == 1)
        {
            const std::uint8_t hi = cpu->ram[0xFFFD];
            cpu->reg.pc = cpu->reg.pc0 = static_cast<u16>(lo | (hi << 8));
            std::fprintf(out, "1 b r fffd %02x %02x\n", static_cast<unsigned>(hi), lines);
            continue;
        }

        if (!cpu->jammed)
        {
            cpu->willTrigger = false;
            cpu->haveAccess = false;
            cpu->execute();
        }

        const unsigned long long cycle = c;
        if (cpu->jammed)
            std::fprintf(out, "%llu b j ffff -- %02x\n", cycle, lines);
        else if (!cpu->haveAccess)
            std::fprintf(out, "%llu b n ---- -- %02x\n", cycle, lines);
        else
        {
            std::fprintf(out, "%llu b %c %04x %02x %02x", cycle, cpu->kind, static_cast<unsigned>(cpu->addr),
                         static_cast<unsigned>(cpu->data), lines);
            if (cpu->kind == 's')
            {
                std::fprintf(out, " c %04x %02x %02x %02x %02x %02x", static_cast<unsigned>(cpu->addr),
                             static_cast<unsigned>(cpu->ra), static_cast<unsigned>(cpu->rx),
                             static_cast<unsigned>(cpu->ry), static_cast<unsigned>(cpu->rs),
                             static_cast<unsigned>(cpu->rp));
                lastFetch = cpu->addr;
                haveFetch = true;
            }
            std::fputc('\n', out);
        }

        if (start.pcLoop && !cpu->jammed && haveFetch && cpu->inFetchPhase() && cpu->reg.pc == lastFetch)
            return true;
    }
    return false;
}
