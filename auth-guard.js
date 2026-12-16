// ==========================================
// STUDYTRACK - AUTHENTICATION PROTECTION
// ==========================================

async function protectStudyTrack() {

    // Use the shared Supabase client
    const supabaseClient = window.studyTrackSupabase;

    if (!supabaseClient) {
        console.error("Supabase client not initialized.");
        window.location.replace("login.html");
        return;
    }

    try {

        // Check authentication session
        const { data, error } =
            await supabaseClient.auth.getSession();

        // Redirect unauthenticated users
        if (error || !data.session) {

            window.location.replace("login.html");
            return;

        }

        // User is authenticated
        document.body.style.visibility = "visible";

        console.log("StudyTrack authentication successful!");

    }

    catch (error) {

        console.error("Authentication error:", error);

        window.location.replace("login.html");

    }

}

// Start authentication protection
protectStudyTrack();