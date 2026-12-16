STUDYTRACK AUTHENTICATION UPDATE

1. Back up your existing StudyTrack folder first.
2. Extract this ZIP into a temporary folder.
3. Copy all files into your existing StudyTrack project folder and replace files when asked.
4. Keep manifest.json and sw.js from your existing project.
5. Open the project through VS Code Live Server (not by double-clicking the HTML file).
6. Open the Live Server root URL. index.html redirects to login.html.
7. Create an account, confirm your email if Supabase requires it, then log in.

SUPABASE DASHBOARD SETTINGS
- In Authentication > URL Configuration, add your Live Server URL to the allowed redirect URLs while testing.
- When deployed, add your HTTPS site URL and update Site URL.
- Email confirmation redirects to the same site origin at /StudyTrack.html.

IMPORTANT LIMITATIONS
- Email/password registration and login are implemented.
- Phone registration currently sends an OTP, but a separate OTP verification screen is still needed to complete phone sign-in.
- StudyTrack browser data is separated by Supabase user in this browser. The existing local data is migrated to the first account that signs in. This is browser-local storage, not cloud sync; to sync across devices, move records into Supabase tables with Row Level Security.
- Password reset includes reset-password.html and reset-password.js; configure that redirect URL in Supabase as well.
