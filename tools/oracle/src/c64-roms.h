// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Commodore's ROMs for a start state of scope `c64` whose roms is "env": the KERNAL, BASIC and character images of the
// folder C64_ROMS names (ADR-1011, decision 4), each checked against its kind's size. Its twin is readEnvRoms in
// tools/roms.mjs, whose messages it writes; that one also reads dos1541.bin and names a known dump of another kind.

#pragma once

#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <stdexcept>
#include <string>
#include <vector>

struct C64Roms
{
    std::vector<std::uint8_t> kernal;  // 8,192 bytes, $E000 to $FFFF
    std::vector<std::uint8_t> basic;   // 8,192 bytes, $A000 to $BFFF
    std::vector<std::uint8_t> chargen; // 4,096 bytes, $D000 to $DFFF
};

namespace c64_roms_detail
{

// ROMS_UNSET in tools/roms.mjs.
inline const char *ROMS_UNSET =
    "C64_ROMS is unset: set it to the folder that holds kernal.bin, basic.bin, chargen.bin and dos1541.bin";

// The sizes of docs/lookups/roms.ts, ROM_SIZES.
constexpr std::size_t KERNAL_SIZE = 8192;
constexpr std::size_t BASIC_SIZE = 8192;
constexpr std::size_t CHARGEN_SIZE = 4096;

// The value of the environment variable `name`, or "" where it is unset. MSVC warns of getenv (C4996), so it reads
// the variable with _dupenv_s.
inline std::string environmentValue(const char *name)
{
#ifdef _MSC_VER
    char *buffer = nullptr;
    std::size_t length = 0;
    if (_dupenv_s(&buffer, &length, name) != 0 || buffer == nullptr)
        return "";
    std::string value(buffer);
    std::free(buffer);
    return value;
#else
    const char *value = std::getenv(name);
    return value == nullptr ? "" : value;
#endif
}

inline std::vector<std::uint8_t> readImage(const std::string &folder, const char *name, const char *kind,
                                           std::size_t size)
{
    const std::filesystem::path path = std::filesystem::path(folder) / name;
    std::ifstream file(path, std::ios::binary);
    if (!file)
        throw std::runtime_error("C64_ROMS: " + folder + " has no " + name);
    std::vector<std::uint8_t> bytes((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    if (bytes.size() != size)
        throw std::runtime_error(std::string("C64_ROMS: ") + name + " holds " + std::to_string(bytes.size()) +
                                 " bytes; a " + kind + " image holds " + std::to_string(size));
    return bytes;
}

} // namespace c64_roms_detail

// Throws std::runtime_error where C64_ROMS is unset or blank, or an image is missing or of another size.
inline C64Roms readEnvRoms()
{
    using namespace c64_roms_detail;
    std::string folder = environmentValue("C64_ROMS");
    const std::size_t first = folder.find_first_not_of(" \t\r\n");
    folder = first == std::string::npos ? "" : folder.substr(first, folder.find_last_not_of(" \t\r\n") - first + 1);
    if (folder.empty())
        throw std::runtime_error(ROMS_UNSET);
    C64Roms roms;
    roms.kernal = readImage(folder, "kernal.bin", "kernal", KERNAL_SIZE);
    roms.basic = readImage(folder, "basic.bin", "basic", BASIC_SIZE);
    roms.chargen = readImage(folder, "chargen.bin", "chargen", CHARGEN_SIZE);
    return roms;
}
