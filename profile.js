// ==========================================
// STUDYTRACK - USER PROFILE MANAGEMENT
// ==========================================

const supabaseClient = window.studyTrackSupabase;

// HTML Elements
const profileForm = document.getElementById("profileForm");
const educationLevel = document.getElementById("educationLevel");

const highSchoolSection = document.getElementById("highSchoolSection");
const universitySection = document.getElementById("universitySection");

const profileMessage = document.getElementById("profileMessage");
const avatarInput = document.getElementById("avatarInput");

let currentUser = null;
let selectedAvatarFile = null;
let currentAvatarPath = null;


// ==========================================
// LOAD AUTHENTICATED USER
// ==========================================

async function loadUserProfile() {

    const { data, error } = await supabaseClient.auth.getUser();

    if (error || !data.user) {
        window.location.replace("login.html");
        return;
    }

    currentUser = data.user;

    document.getElementById("email").value =
        currentUser.email || "";

    await loadProfile();
}


// ==========================================
// SHOW EDUCATION SECTIONS
// ==========================================

educationLevel.addEventListener("change", function () {

    highSchoolSection.classList.add("hidden");
    universitySection.classList.add("hidden");

    if (this.value === "High School") {
        highSchoolSection.classList.remove("hidden");
    }

    if (this.value === "University") {
        universitySection.classList.remove("hidden");
    }

});


// ==========================================
// LOAD EXISTING PROFILE
// ==========================================

async function loadProfile() {

    const { data, error } = await supabaseClient
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .maybeSingle();

    if (error) {
        console.error("Profile loading error:", error);
        return;
    }

    if (!data) return;
    currentAvatarPath = data.avatar_url || null;

    // Load saved profile picture
if (currentAvatarPath) {

    const { data: imageData, error: imageError } =
        await supabaseClient
            .storage
            .from("profile-avatars")
            .createSignedUrl(currentAvatarPath, 3600);

    if (imageError) {
        console.error("Profile picture loading error:", imageError);
    } else {
        document.getElementById("profileImage").src =
            imageData.signedUrl;
    }
}

    document.getElementById("fullName").value =
        data.full_name || "";

    educationLevel.value = data.education_level || "";

    document.getElementById("schoolName").value =
        data.education_level === "High School"
            ? data.institution_name || ""
            : "";

    document.getElementById("grade").value =
        data.education_level === "High School"
            ? data.grade_or_year || ""
            : "";

    document.getElementById("stream").value =
        data.education_level === "High School"
            ? data.academic_stream || ""
            : "";

    document.getElementById("universityName").value =
        data.education_level === "University"
            ? data.institution_name || ""
            : "";

    document.getElementById("academicYear").value =
        data.education_level === "University"
            ? data.grade_or_year || ""
            : "";

    document.getElementById("department").value =
        data.department || "";

    document.getElementById("fieldOfStudy").value =
        data.field_of_study || "";

    educationLevel.dispatchEvent(new Event("change"));

}

// ==========================================
// UPLOAD PROFILE PICTURE TO SUPABASE
// ==========================================

async function uploadProfilePicture() {

    if (!selectedAvatarFile) {
        return null;
    }

    const file = selectedAvatarFile;

    const fileExtension = file.name.split(".").pop().toLowerCase();

    const filePath =
        `${currentUser.id}/${crypto.randomUUID()}.${fileExtension}`;

    const { error } = await supabaseClient
        .storage
        .from("profile-avatars")
        .upload(filePath, file, {
            contentType: file.type,
            upsert: false
        });

    if (error) {
        throw error;
    }

    selectedAvatarFile = null;

    return filePath;
}


// ==========================================
// SAVE PROFILE
// ==========================================

profileForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    if (!currentUser) return;

    const level = educationLevel.value;

    if (!level) {
        alert("Please select your education level.");
        return;
    }
    // Upload selected profile picture
let avatarPath = currentAvatarPath;

if (selectedAvatarFile) {
    try {
        avatarPath = await uploadProfilePicture();
    } catch (error) {
        console.error("Avatar upload error:", error);
        profileMessage.textContent =
            "Profile picture upload failed: " + error.message;
        profileMessage.style.color = "red";
        return;
    }
}

    const profileData = {
        

        id: currentUser.id,

        full_name:
            document.getElementById("fullName").value.trim(),

        avatar_url: avatarPath,

        education_level: level,

        institution_name:
            level === "High School"
                ? document.getElementById("schoolName").value.trim()
                : document.getElementById("universityName").value.trim(),

        grade_or_year:
            level === "High School"
                ? document.getElementById("grade").value
                : document.getElementById("academicYear").value,

        academic_stream:
            level === "High School"
                ? document.getElementById("stream").value.trim()
                : null,

        department:
            level === "University"
                ? document.getElementById("department").value.trim()
                : null,

        field_of_study:
            level === "University"
                ? document.getElementById("fieldOfStudy").value.trim()
                : null,

        updated_at: new Date().toISOString()

    };

    const { error } = await supabaseClient
        .from("profiles")
        .upsert(profileData);

    if (error) {

        console.error("Profile saving error:", error);

        profileMessage.textContent =
            "Unable to save profile: " + error.message;

        return;
    }

    profileMessage.textContent =
        "Your profile was saved successfully!";

    profileMessage.style.color = "green";

});

// ==========================================
// PROFILE PICTURE SELECTION AND PREVIEW
// ==========================================

avatarInput.addEventListener("change", function () {

    const file = this.files[0];

    if (!file) return;

    // Check image type
    if (!file.type.startsWith("image/")) {
        alert("Please select a valid image.");
        this.value = "";
        return;
    }

    // Check image size (maximum 2 MB)
    if (file.size > 2 * 1024 * 1024) {
        alert("Image size must be less than 2 MB.");
        this.value = "";
        return;
    }

    selectedAvatarFile = file;

    // Display preview
    document.getElementById("profileImage").src =
        URL.createObjectURL(file);

});

// ==========================================
// NAVIGATION
// ==========================================

document.getElementById("backToDashboard")
    .addEventListener("click", function () {

        window.location.href = "StudyTrack.html";

    });


document.getElementById("logoutButton")
    .addEventListener("click", async function () {

        const { error } = await supabaseClient.auth.signOut();

        if (error) {
            alert("Logout failed: " + error.message);
            return;
        }

        window.location.replace("login.html");

    });


// ==========================================
// INITIALIZE PROFILE PAGE
// ==========================================

loadUserProfile();