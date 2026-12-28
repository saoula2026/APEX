# APEX — raw errors captured (2026-12-28 session)

Raw captures from Metro (`/tmp/opencode/app-apex.log`), backend
(`/tmp/opencode/apex-backend.log`), Vite (`/tmp/opencode/apex-frontend.log`),
Obscura console (`/tmp/opencode/obscura-matrix-results.json`), and test logs.
Secrets/tokens are not reproduced. Warnings are recorded, not suppressed.

## 1. FIXED — Login screen crash (Expo web)

Opening the login form crashed React DOM:

```
Uncaught Error: Failed to set an indexed property [0] on 'CSSStyleDeclaration': Indexed property setter is not supported.
```

Component stack (Obscura console):

```
The above error occurred in the <a> component:
    at a
    at Pressable (expo-router bundle)
    at RNSlotHOC
    at ExpoRouterLink
    at ScrollView
    at KeyboardAvoidingView
```

Root cause: `APP/app/(auth)/login.tsx` used
`<Link href="/forgot-password" asChild>` around a `Pressable` whose `style` was
an **array** (`[styles.forgotPasswordPressable, isArabic && styles.rtlForgot]`).
Expo Router's Slot forwarded that array to the DOM `<a>` element; React DOM
treated array indices as style properties and threw.
Fix: single pre-merged styles (`forgotPasswordPressable`,
`forgotPasswordPressableRtl`), plus regression test
`APP/src/__tests__/web-link-style.test.ts`. After the fix the Obscura flow
reached the form and the dashboard. This was Expo **web**; native was not run.

## 2. UNRESOLVED — ScrollView stack overflow (Expo web)

```
CONSOLE error Timer error: RangeError: Maximum call stack size exceeded
    at ScrollView.scrollResponderScrollTo (expo-router entry.bundle, platform=web ...)
```

Observed ×4 during onboarding/category scrolling in the web build. No fix
applied this session; recorded as-is.

## 3. UNRESOLVED — Unexpected text node (Expo web)

```
CONSOLE error Unexpected text node: . A text node cannot be a child of a <View>.
```

Observed ×6 around the create-project screen mount. No literal `.` JSX text was
found in that screen or `NativeSelect`; emitting component not yet identified.
Also observed in the previous session with the same count. Not hidden.

## 4. UNRESOLVED — AI questions endpoint 404 (web)

```
HTTP 404 POST http://127.0.0.1:5000/api/ai/questions
```

Captured while visiting the AI Assistant tab. The chat screen renders, but this
POST returns 404 against the local backend. Recorded; not fixed this session.

## 5. External resource 404s (web)

```
HTTP 404 GET https://images.unsplash.com/photo-1541888941259-7907ff12adfe?auto=format&fit=crop&q=80&w=1200
HTTP 404 GET https://images.unsplash.com/photo-1541888946425-d81bb19480c5?q=80&w=600&auto=format&fit=crop
```

External Unsplash images referenced by the UI. Recorded; no mock substitution.

## 6. React Native Web warnings (web only)

```
CONSOLE warning "shadow*" style props are deprecated. Use "boxShadow".
CONSOLE warning Animated: `useNativeDriver` is not supported because the native animated module is missing. Falling back to JS-based animation...
CONSOLE warning props.pointerEvents is deprecated. Use style.pointerEvents
```

Present on every web load. Not suppressed.

## 7. Expo CLI startup errors (fixed in launcher)

```
TypeError: fetch failed
CommandError: Specify at most one of: --offline, --host, --tunnel, --lan, --localhost
```

First: Expo CLI network metadata fetch failed before bind. Second: passing both
`--offline` and `--localhost` is invalid. `run-local.sh` now uses `--offline`
without a host flag; Expo then bound `:8081` successfully.

## 8. Expected backend errors under local test conditions

```
[Server Error] Error: Must supply api_key   (Cloudinary upload without credentials — project image path)
AI Service Error: GroqError: The GROQ_API_KEY environment variable is missing... (AI expert without key — controlled failure, no stack in response)
HTTP 401 POST /api/login  ->  {"code":"AUTH_ERROR","message":"Invalid credentials"}  (wrong-password check)
expired access token       -> 401 {"code":"AUTH_ERROR","message":"Invalid or expired token"}
```

These are expected local-environment failures, verified as controlled responses.

## 9. Obscura limitation

```
browserContext.setOffline: Protocol error (Network.emulateNetworkConditions): Unknown Network method: emulateNetworkConditions
```

Obscura 0.2.9 does not support Chromium offline emulation via Playwright, so the
in-browser offline step is NOT RUN (see `docs/test-matrix.md`).

## 10. Metro log noise

```
(node:...) Warning: The 'NO_COLOR' env is ignored due to the 'FORCE_COLOR' env being set.
```

Repeated by Metro workers; harmless, recorded here for completeness.

## 11. Verify-OTP copy defect (web)

Visiting `/verify-otp` logged-out renders:

```
Enter the reset token sent to undefined.
```

The email interpolation shows literal `undefined` when no email is in navigation
state. Recorded; not fixed this session.

## 12. Calculation-details by project_details_id (web) — FAIL

Opening `/calculation-details/<project_details_id>` for a saved Matrix Project
leaf renders:

```
Apex Calculation Not Found This calculation may have been removed or ...
```

The same leaf is visible in Estimation History and All Calculations. The details
route apparently does not resolve `project_details_id` the way history links do.
Recorded as FAIL in `docs/test-matrix.md`; not fixed this session.

## 13. Auth deep-link navigation warning (web)

Directly opening `/register` while already authenticated logged:

```
Attempted to navigate before mounting the Root Layout component...
```

Auth routes (`/forgot-password`, `/verify-otp`, `/reset-password`) redirect to
the dashboard while authenticated (expected guard behaviour); logged-out visits
render normally.
