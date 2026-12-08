// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The oracle's runner: VirtualC64's Peddle CPU behind the trace of docs/designs/emulator-design.md, sections 11.1 to
// 11.3. The trace's first line is its header, which holds the SHA-256 of the start-state file.
// Usage: oracle --start <file.start.json> [--out <trace file>]
// Exit code: 0 when the run reaches its stop, 1 when the start state is wrong or a file can't be read or written, 2 on
// a usage error.

#include "vcconfig.h"
#include "Emulator.h"
#include "C64.h"
#include "Peddle.h"

#include "sha256.h"
#include "start-state.h"

#include <cstdint>
#include <exception>
#include <filesystem>
#include <cstdio>
#include <memory>
#include <string>
#include <vector>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

#ifndef ORACLE_PRODUCER
#define ORACLE_PRODUCER "virtualc64"
#endif

namespace
{

int fail(const std::string &message, int code)
{
    std::fprintf(stderr, "oracle: %s\n", message.c_str());
    return code;
}

bool readFile(const std::string &path, std::vector<std::uint8_t> &bytes)
{
    std::FILE *file = std::fopen(path.c_str(), "rb");
    if (file == nullptr)
        return false;
    std::uint8_t chunk[65536];
    std::size_t count;
    while ((count = std::fread(chunk, 1, sizeof chunk, file)) > 0)
        bytes.insert(bytes.end(), chunk, chunk + count);
    const bool ok = std::ferror(file) == 0;
    std::fclose(file);
    return ok;
}

} // namespace

int main(int argc, char **argv)
{
    const std::string usage = "usage: oracle --start <file.start.json> [--out <trace file>]";
    std::string startArg;
    std::string outArg;
    for (int i = 1; i < argc; i++)
    {
        const std::string arg = argv[i];
        if (arg == "--start")
        {
            if (i + 1 >= argc)
                return fail("--start needs a file", 2);
            startArg = argv[++i];
        }
        else if (arg == "--out")
        {
            if (i + 1 >= argc)
                return fail("--out needs a file", 2);
            outArg = argv[++i];
        }
        else if (!arg.empty() && arg[0] == '-')
            return fail("unknown option " + arg, 2);
        else
            return fail("unexpected argument " + arg, 2);
    }
    if (startArg.empty())
        return fail(usage, 2);

    std::vector<std::uint8_t> startBytes;
    if (!readFile(startArg, startBytes))
        return fail("cannot read " + startArg, 1);
    const std::string startHash = sha256Hex(startBytes);

    StartState state;
    try
    {
        const std::filesystem::path startPath = std::filesystem::u8path(startArg);
        state = parseStartState(std::string(startBytes.begin(), startBytes.end()), startPath.parent_path());
    }
    catch (const std::exception &error)
    {
        return fail(error.what(), 1);
    }

    std::FILE *out = stdout;
    if (!outArg.empty())
    {
        out = std::fopen(outArg.c_str(), "wb");
        if (out == nullptr)
            return fail("cannot write " + outArg, 1);
    }
#ifdef _WIN32
    else
    {
        _setmode(_fileno(stdout), _O_BINARY);
    }
#endif
    std::setvbuf(out, nullptr, _IOFBF, 1 << 20);

    // The link against VCCore is proved by constructing the machine; it is never launched.
    auto emulator = std::make_unique<vc64::Emulator>();
    auto c64 = std::make_unique<vc64::C64>(*emulator, 0);

    std::fprintf(out,
                 "#ncode-c64-trace {\"v\":1,\"scope\":\"cpu\",\"producer\":\"%s\",\"columns\":[\"bus\",\"cpu\"],"
                 "\"start\":\"%s\"}\n",
                 ORACLE_PRODUCER, startHash.c_str());

    int code = 0;
    if (std::fflush(out) != 0)
        code = fail("cannot write the trace", 1);
    if (out != stdout && std::fclose(out) != 0 && code == 0)
        code = fail("cannot write " + outArg, 1);
    return code;
}
