// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The symbols that keep the SID module free of imports. Each is defined here, in an object the linker reads before
// the SDK's archives, so the archive member that defines it, and the WASI calls that member makes, are never linked.
// A failure traps: the module has no way to print or to exit (docs/designs/sid.md).
#include <cstddef>

extern "C" {

// libc's abort() ends in proc_exit, and libc++abi's message goes through stdio to fd_write, fd_seek and fd_close.
[[noreturn]] void abort(void) { __builtin_trap(); }
[[noreturn]] void __abort_message(const char*, ...) { __builtin_trap(); }
[[noreturn]] void __cxa_pure_virtual(void) { __builtin_trap(); }

// Nothing in the module ever exits, so no static destructor is registered.
int __cxa_atexit(void (*)(void*), void*, void*) { return 0; }

// libc++'s shared_ptr takes a pthread mutex, and the module has one thread.
int pthread_mutex_lock(void*) { return 0; }
int pthread_mutex_unlock(void*) { return 0; }

// SID.cpp throws SIDError for an enum value out of range, which the wrapper never passes.
void* __cxa_allocate_exception(size_t) { __builtin_trap(); }
[[noreturn]] void __cxa_throw(void*, void*, void (*)(void*)) { __builtin_trap(); }

}  // extern "C"

namespace std {
inline namespace __2 {

// libc++'s hardening checks print through stdio before they abort.
[[noreturn]] void __libcpp_verbose_abort(const char*, ...) noexcept { __builtin_trap(); }

}  // namespace __2
}  // namespace std
