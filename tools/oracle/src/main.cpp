// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The oracle's runner: VirtualC64's Peddle CPU (scope `cpu`) or its whole machine (scope `c64`) behind the trace of
// docs/designs/emulator-design.md, sections 11.1 to 11.3. The trace's first line is its header, which holds the SHA-256
// of the start-state file.
// Usage: oracle --start <file.start.json> [--out <trace file>] [--frame <frame file>]
// --frame, in scope `c64`, also writes the last frame the run finished as a frame file (section 11.5).
// Exit code: 0 when the run reaches its stop, 1 when the start state is wrong or a file can't be read or written, 2 on
// a usage error.

#include "vcconfig.h"
#include "Emulator.h"
#include "C64.h"
#include "Peddle.h"

#include "c64-roms.h"
#include "c64-scope.h"
#include "c64-start-state.h"
#include "cpu-scope.h"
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
#else
#include <fcntl.h>
#include <unistd.h>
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

// Opens path for writing, or returns null.
std::FILE *openForWriting(const std::string &path)
{
#ifdef _WIN32
    return std::fopen(path.c_str(), "wb");
#else
    // Mode 0644: the file is never world-writable, whatever the umask.
    const int fd = ::open(path.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
    std::FILE *file = fd < 0 ? nullptr : ::fdopen(fd, "wb");
    if (file == nullptr && fd >= 0)
        ::close(fd);
    return file;
#endif
}

} // namespace

int main(int argc, char **argv)
{
    const std::string usage = "usage: oracle --start <file.start.json> [--out <trace file>] [--frame <frame file>]";
    std::string startArg;
    std::string outArg;
    std::string frameArg;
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
        else if (arg == "--frame")
        {
            if (i + 1 >= argc)
                return fail("--frame needs a file", 2);
            frameArg = argv[++i];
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

    const std::string startText(startBytes.begin(), startBytes.end());
    const bool wholeMachine = startScope(startText) == "c64";
    if (!frameArg.empty() && !wholeMachine)
        return fail("--frame needs a start state of scope c64", 2);
    StartState state{};
    C64StartState c64State{};
    try
    {
        const std::filesystem::path startPath = std::filesystem::u8path(startArg);
        if (wholeMachine)
            c64State = parseC64StartState(startText, startPath.parent_path());
        else
            state = parseStartState(startText, startPath.parent_path());
    }
    catch (const std::exception &error)
    {
        return fail(error.what(), 1);
    }

    C64Roms roms{};
    if (wholeMachine && c64State.envRoms)
    {
        try
        {
            roms = readEnvRoms();
        }
        catch (const std::exception &error)
        {
            return fail(error.what(), 1);
        }
    }

    std::FILE *frameOut = nullptr;
    if (!frameArg.empty())
    {
        frameOut = openForWriting(frameArg);
        if (frameOut == nullptr)
            return fail("cannot write " + frameArg, 1);
    }
    std::FILE *out = stdout;
    if (!outArg.empty())
    {
        out = openForWriting(outArg);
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

    int code = 0;
    if (wholeMachine)
    {
        std::fprintf(out,
                     "#ncode-c64-trace {\"v\":1,\"scope\":\"c64\",\"producer\":\"%s\",\"model\":\"6569\","
                     "\"columns\":[\"bus\",\"cpu\",\"vic\",\"cia1\",\"cia2\",\"port\"],\"start\":\"%s\"}\n",
                     ORACLE_PRODUCER, startHash.c_str());
        try
        {
            runC64Scope(c64State, c64State.envRoms ? &roms : nullptr, out, frameOut);
            std::fprintf(stderr, "oracle: stopped after stop.cycles\n");
        }
        catch (const std::exception &error)
        {
            code = fail(error.what(), 1);
        }
    }
    else
    {
        std::fprintf(out,
                     "#ncode-c64-trace {\"v\":1,\"scope\":\"cpu\",\"producer\":\"%s\",\"columns\":[\"bus\",\"cpu\"],"
                     "\"start\":\"%s\"}\n",
                     ORACLE_PRODUCER, startHash.c_str());

        const bool looped = runCpuScope(state, out);
        std::fprintf(stderr, looped ? "oracle: stopped by pcLoop\n" : "oracle: stopped after stop.cycles\n");
    }

    // A write that failed during the run sets the stream's error flag, even when this last flush succeeds.
    if (std::fflush(out) != 0 || std::ferror(out) != 0)
        code = fail("cannot write the trace", 1);
    if (out != stdout && std::fclose(out) != 0 && code == 0)
        code = fail("cannot write " + outArg, 1);
    if (frameOut != nullptr && std::fclose(frameOut) != 0 && code == 0)
        code = fail("cannot write " + frameArg, 1);
    return code;
}
