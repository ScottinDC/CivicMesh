// Local macOS login-keychain bridge. Runtime modes never permit authentication UI.
#include <Security/Security.h>
#include <CoreFoundation/CoreFoundation.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

static int valid_account(const char *s) {
    size_t n = strlen(s);
    if (n < 1 || n > 40 || s[0] < 'a' || s[0] > 'z') return 0;
    for (size_t i = 1; i < n; i++)
        if (!((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= '0' && s[i] <= '9') || s[i] == '-')) return 0;
    return 1;
}
int main(int argc, char **argv) {
    if (argc != 3 || !valid_account(argv[2])) return 2;
    int read_secret = strcmp(argv[1], "read") == 0;
    if (!read_secret && strcmp(argv[1], "check") != 0) return 2;
    if (read_secret && isatty(STDOUT_FILENO)) return 2; // Never print a PAT to a terminal.
    Boolean previous = true;
    {
        if (SecKeychainGetUserInteractionAllowed(&previous) != errSecSuccess) return 3;
        if (SecKeychainSetUserInteractionAllowed(false) != errSecSuccess) return 3;
    }
    const char *service = "org.civicmesh.airtable.read";
    UInt32 length = 0; void *bytes = NULL;
    OSStatus status = SecKeychainFindGenericPassword(NULL, (UInt32)strlen(service), service,
        (UInt32)strlen(argv[2]), argv[2], &length, &bytes, NULL);
    SecKeychainSetUserInteractionAllowed(previous);
    int result = 0;
    if (status != errSecSuccess || length < 13 || length > 1003 || !bytes || memcmp(bytes, "pat", 3) != 0) {
        fputs("Keychain credential unavailable; explicit setup or unlock required.\n", stderr); result = 3;
    } else if (read_secret) {
        if (fwrite(bytes, 1, length, stdout) != length) result = 3;
    } else {
        puts("Keychain access succeeded; no credential displayed.");
    }
    if (bytes) {
        memset_s(bytes, length, 0, length);
        SecKeychainItemFreeContent(NULL, bytes);
    }
    return result;
}
