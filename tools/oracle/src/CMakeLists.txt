# Builds the project's oracle runner: VirtualC64's Peddle CPU behind the trace of docs/designs/emulator-design.md,
# linked against the VCCore library of the checkout that tools/oracle/fetch.mjs makes and runs this file for.
cmake_minimum_required(VERSION 3.20 FATAL_ERROR)
project(NCodeC64Oracle CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED True)
set(CMAKE_CXX_EXTENSIONS False)
set(VC64_DIR "" CACHE PATH "The VirtualC64 checkout tools/oracle/fetch.mjs made")
set(ORACLE_PRODUCER "virtualc64" CACHE STRING "The producer the trace header names")
if(NOT EXISTS "${VC64_DIR}/VCCore/CMakeLists.txt")
  message(FATAL_ERROR "VC64_DIR does not hold VirtualC64: run node tools/oracle/fetch.mjs")
endif()
# MSVC compiles a project's files one after another unless /MP lets it start one compiler per processor; under the
# Visual Studio generator it is the only way to compile in parallel within a project. Set before add_subdirectory,
# it reaches VCCore and every library VCCore builds.
if(MSVC)
  add_compile_options(/MP)
endif()
add_subdirectory("${VC64_DIR}/VCCore" vccore EXCLUDE_FROM_ALL)
add_executable(oracle main.cpp)
target_link_libraries(oracle PRIVATE VCCore)
target_compile_definitions(oracle PRIVATE ORACLE_PRODUCER="${ORACLE_PRODUCER}")
set_target_properties(oracle PROPERTIES
  RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bin"
  RUNTIME_OUTPUT_DIRECTORY_RELEASE "${CMAKE_BINARY_DIR}/bin")
