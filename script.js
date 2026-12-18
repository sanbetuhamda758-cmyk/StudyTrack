
// ==========================================
// STUDYTRACK - ACADEMIC MANAGEMENT SYSTEM
// ==========================================


// ==========================================
// 1. HTML ELEMENTS
// ==========================================
console.log("SCRIPT.JS UPDATED VERSION LOADED");

const searchInput = document.getElementById("searchInput");
const searchButton = document.getElementById("searchButton");
const clearSearchButton = document.getElementById("clearSearch");
const searchResults = document.getElementById("searchResults");

const calendar = document.getElementById("calendar");
const monthYear = document.getElementById("monthYear");

const previousButton = document.getElementById("prevMonth");
const nextButton = document.getElementById("nextMonth");

const selectedDateText = document.getElementById("selectedDate");

const courseInput = document.getElementById("course");
const hoursInput = document.getElementById("hours");
const notesInput = document.getElementById("notes");

const saveButton = document.getElementById("saveRecord");
const cancelEditButton = document.getElementById("cancelEdit");
const completeButton = document.getElementById("completeDay");

const dailyRecords = document.getElementById("dailyRecords");

const exportBackupButton = document.getElementById("exportBackup");
const importBackupFile = document.getElementById("importBackupFile");
const importBackupButton = document.getElementById("importBackup");
const backupMessage = document.getElementById("backupMessage");

// Track the study record being edited

let editingRecordIndex = null;
let editingRecordDate = null;

const newCourseInput = document.getElementById("newCourse");
const addCourseButton = document.getElementById("addCourse");

const removeCustomCourseSelect = document.getElementById("removeCustomCourse");
const deleteCourseButton = document.getElementById("deleteCourse");

// ==========================================
// 2. USER-SCOPED LOCAL DATA + SUPABASE SYNC
// ==========================================

function loadData(key, defaultValue) {
    try {
        const saved = localStorage.getItem(key);
        return saved === null ? defaultValue : JSON.parse(saved);
    } catch (error) {
        console.error("Error loading local data:", key, error);
        return defaultValue;
    }
}

const supabaseClient = window.studyTrackSupabase;
let currentUserId = null;
let appDataReady = false;
let settingsSyncReady = false;
let settingsSyncTimer = null;
let studyRecords = {};
let completedDays = {};
let customCourses = [];
let timetable = [];

function userStorageKey(key) {
    if (!currentUserId) throw new Error("Cannot access user data before authentication.");
    return `studyTrack_${currentUserId}_${key}`;
}

function loadUserData(key, fallback) {
    return loadData(userStorageKey(key), fallback);
}

function writeUserData(key, value) {
    localStorage.setItem(userStorageKey(key), JSON.stringify(value));
}

function saveUserData(key, value) {
    if (!currentUserId || !appDataReady) {
        console.warn(`Skipped saving ${key}: authenticated user data is not ready.`);
        return false;
    }
    writeUserData(key, value);
    if (["completedDays", "customCourses", "timetable"].includes(key)) {
        scheduleSettingsSync();
    }
    return true;
}

function ensureRecordIds() {
    let changed = false;
    Object.values(studyRecords).forEach(records => {
        if (!Array.isArray(records)) return;
        records.forEach(record => {
            if (!record.id) {
                record.id = crypto.randomUUID();
                changed = true;
            }
        });
    });
    if (changed && currentUserId) writeUserData("studyRecords", studyRecords);
    console.log("Study record IDs verified.");
}

// Migrate the old, unscoped browser data once, to the first account that signs
// in after this update. If this browser has held multiple users' data, export
// a backup first and migrate only the correct account's data.
function loadAuthenticatedUserData() {
    const marker = "studyTrackLegacyMigrationComplete";
    const alreadyMigrated = localStorage.getItem(marker) === "true";
    const hasUserData = localStorage.getItem(userStorageKey("studyRecords")) !== null ||
        localStorage.getItem(userStorageKey("completedDays")) !== null ||
        localStorage.getItem(userStorageKey("customCourses")) !== null ||
        localStorage.getItem(userStorageKey("timetable")) !== null;

    if (!alreadyMigrated && !hasUserData) {
        const legacyRecords = loadData("studyRecords", {});
        const legacyCompleted = loadData("completedDays", {});
        const legacyCourses = loadData("customCourses", []);
        const legacyTimetable = loadData("studyTrackTimetable", []);
        writeUserData("studyRecords", legacyRecords);
        writeUserData("completedDays", legacyCompleted);
        writeUserData("customCourses", legacyCourses);
        writeUserData("timetable", legacyTimetable);
        localStorage.setItem(marker, "true");
        console.log("Legacy StudyTrack data migrated to this account.");
    }

    studyRecords = loadUserData("studyRecords", {});
    completedDays = loadUserData("completedDays", {});
    customCourses = loadUserData("customCourses", []);
    timetable = loadUserData("timetable", []);
    if (!studyRecords || typeof studyRecords !== "object" || Array.isArray(studyRecords)) studyRecords = {};
    if (!completedDays || typeof completedDays !== "object" || Array.isArray(completedDays)) completedDays = {};
    if (!Array.isArray(customCourses)) customCourses = [];
    if (!Array.isArray(timetable)) timetable = [];
    ensureRecordIds();
}

function flattenLocalStudyRecords() {
    const rows = [];
    Object.entries(studyRecords).forEach(([date, records]) => {
        if (!Array.isArray(records)) return;
        records.forEach(record => {
            if (!record.id) record.id = crypto.randomUUID();
            rows.push({
                id: record.id,
                user_id: currentUserId,
                study_date: date,
                course: record.course,
                hours: Number(record.hours),
                notes: record.notes || ""
            });
        });
    });
    return rows;
}

async function getDeletedRecordIds() {
    const { data, error } = await supabaseClient
        .from("deleted_study_records")
        .select("record_id")
        .eq("user_id", currentUserId);
    if (error) throw error;
    return new Set((data || []).map(row => row.record_id));
}

async function downloadCloudStudyRecords(deletedIds = new Set()) {
    const { data, error } = await supabaseClient
        .from("study_records")
        .select("id, study_date, course, hours, notes")
        .eq("user_id", currentUserId);
    if (error) throw error;

    // Do not restore rows that have a deletion tombstone.
    const validRows = (data || []).filter(row => !deletedIds.has(row.id));
    const cloudIds = new Set(validRows.map(row => row.id));

    // Remove local rows marked deleted in the cloud.
    Object.keys(studyRecords).forEach(date => {
        studyRecords[date] = (studyRecords[date] || []).filter(record => !deletedIds.has(record.id));
        if (studyRecords[date].length === 0) delete studyRecords[date];
    });

    validRows.forEach(row => {
        const date = row.study_date;
        if (!Array.isArray(studyRecords[date])) studyRecords[date] = [];
        const cloudRecord = {
            id: row.id,
            course: row.course,
            hours: Number(row.hours),
            notes: row.notes || ""
        };
        const index = studyRecords[date].findIndex(item => item.id === row.id);
        if (index === -1) studyRecords[date].push(cloudRecord);
        else studyRecords[date][index] = cloudRecord; // Cloud wins for matching IDs.
    });

    writeUserData("studyRecords", studyRecords);
    console.log("Cloud study records downloaded:", validRows.length);
    return { rows: validRows, ids: cloudIds };
}

async function uploadLocalOnlyRecords(cloudIds, deletedIds) {
    const localRows = flattenLocalStudyRecords().filter(row =>
        !cloudIds.has(row.id) && !deletedIds.has(row.id)
    );
    for (let i = 0; i < localRows.length; i += 500) {
        const { error } = await supabaseClient
            .from("study_records")
            .insert(localRows.slice(i, i + 500));
        if (error) throw error;
    }
    if (localRows.length) console.log("Local-only records uploaded:", localRows.length);
}

async function syncStudyRecordToCloud(date, record) {
    if (!currentUserId || !appDataReady || !record) return false;
    try {
        const { data: tombstone, error: tombstoneError } = await supabaseClient
            .from("deleted_study_records")
            .select("record_id")
            .eq("record_id", record.id)
            .eq("user_id", currentUserId)
            .maybeSingle();
        if (tombstoneError) throw tombstoneError;
        if (tombstone) {
            console.warn("Upload blocked: this record has been deleted.", record.id);
            return false;
        }

        const { error } = await supabaseClient
            .from("study_records")
            .upsert({
                id: record.id,
                user_id: currentUserId,
                study_date: date,
                course: record.course,
                hours: Number(record.hours),
                notes: record.notes || ""
            }, { onConflict: "id" });
        if (error) throw error;
        console.log("Study record synchronized:", record.id);
        return true;
    } catch (error) {
        console.error("Study record cloud sync failed:", error);
        return false;
    }
}

async function deleteStudyRecordFromCloud(recordId) {
    if (!currentUserId || !recordId) return false;
    try {
        // Write the tombstone first so another device cannot re-upload the row.
        const { error: tombstoneError } = await supabaseClient
            .from("deleted_study_records")
            .upsert({ record_id: recordId, user_id: currentUserId, deleted_at: new Date().toISOString() },
                { onConflict: "record_id" });
        if (tombstoneError) throw tombstoneError;

        const { error } = await supabaseClient
            .from("study_records")
            .delete()
            .eq("id", recordId)
            .eq("user_id", currentUserId);
        if (error) throw error;
        console.log("Study record deleted from cloud:", recordId);
        return true;
    } catch (error) {
        console.error("Study record cloud deletion failed:", error);
        return false;
    }
}

async function syncUserSettingsToCloud(force = false) {
    if (!currentUserId || (!settingsSyncReady && !force)) return false;
    const { error } = await supabaseClient
        .from("studytrack_settings")
        .upsert({
            user_id: currentUserId,
            completed_days: completedDays,
            custom_courses: customCourses,
            timetable: timetable,
            updated_at: new Date().toISOString()
        }, { onConflict: "user_id" });
    if (error) throw error;
    return true;
}

function scheduleSettingsSync() {
    if (!currentUserId || !settingsSyncReady) return;
    clearTimeout(settingsSyncTimer);
    settingsSyncTimer = setTimeout(async () => {
        try {
            await syncUserSettingsToCloud();
            console.log("StudyTrack settings synchronized.");
        } catch (error) {
            console.error("Settings cloud sync failed:", error);
        }
    }, 700);
}

async function downloadUserSettings() {
    const { data, error } = await supabaseClient
        .from("studytrack_settings")
        .select("completed_days, custom_courses, timetable")
        .eq("user_id", currentUserId)
        .maybeSingle();
    if (error) throw error;

    if (data) {
        completedDays = data.completed_days || {};
        customCourses = Array.isArray(data.custom_courses) ? data.custom_courses : [];
        timetable = Array.isArray(data.timetable) ? data.timetable : [];
    } else {
        // First cloud setup: preserve this account's existing local settings.
        await syncUserSettingsToCloud(true);
    }

    // Initialization writes intentionally bypass saveUserData's readiness guard.
    writeUserData("completedDays", completedDays);
    writeUserData("customCourses", customCourses);
    writeUserData("timetable", timetable);
}

async function initializeStudySync() {
    let currentStep = "Starting initialization";

    try {
        if (!supabaseClient) {
            throw new Error("Supabase client is not initialized.");
        }

        currentStep = "Checking authenticated user";
        const { data, error } = await supabaseClient.auth.getUser();

        if (error) throw error;
        if (!data.user) {
            throw new Error("No authenticated user found.");
        }

        currentUserId = data.user.id;

        currentStep = "Loading authenticated user data";
        await loadAuthenticatedUserData();

        currentStep = "Loading deleted record IDs";
        const deletedIds = await getDeletedRecordIds();

        currentStep = "Downloading cloud study records";
        const cloudState = await downloadCloudStudyRecords(deletedIds);

        currentStep = "Uploading local records";
        await uploadLocalOnlyRecords(cloudState.ids, deletedIds);

        currentStep = "Downloading user settings";
        await downloadUserSettings();

        currentStep = "Updating application data";

        appDataReady = true;
        settingsSyncReady = true;

        writeUserData("studyRecords", studyRecords);

        displayCourses();
        updateSelectedDate();
        generateCalendar();
        displayDailyRecords();
        updateDashboard();
        displayTimetable();
        generateMonthlyReport();

        console.log("StudyTrack initialization successful.");	
		
    } catch (error) {
        console.error("FAILED AT:", currentStep);
        console.error("ERROR DETAILS:", error);

        alert(
            "StudyTrack initialization failed at: " +
            currentStep +
            ". Check the browser console."
        );
    }
}

console.log("Starting authenticated StudyTrack initialization...");
initializeStudySync();

// ==========================================
// 3. CURRENT DATE
// ==========================================

let currentDate = new Date();

let selectedDate = new Date();


// ==========================================
// 4. DATE FORMATTING
// ==========================================

function formatDate(date) {

    const year = date.getFullYear();

    const month = String(date.getMonth() + 1).padStart(2, "0");

    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;

}

// ==========================================
// 5. DISPLAY COURSES
// ==========================================

function displayCourses() {

    // Remove existing custom course options

    courseInput.querySelectorAll(".custom-course").forEach(option => {
        option.remove();
    });

    // Add saved custom courses to dropdown

    customCourses.forEach(course => {

        const option = document.createElement("option");

        option.value = course;

        option.textContent = course;

        option.classList.add("custom-course");

        courseInput.appendChild(option);

    });

    // Display custom courses with delete buttons

    displayCustomCourses();

}


// ==========================================
// DISPLAY CUSTOM COURSES
// ==========================================

function displayCustomCourses() {
    removeCustomCourseSelect.innerHTML =
        '<option value="">Select a custom course</option>';

    customCourses.forEach(course => {
        const option = document.createElement("option");
        option.value = course;
        option.textContent = course;

        removeCustomCourseSelect.appendChild(option);
    });
}
deleteCourseButton.addEventListener("click", function () {
    const courseToDelete = removeCustomCourseSelect.value;

    if (!courseToDelete) {
        alert("Please select a custom course to delete.");
        return;
    }

    const confirmed = confirm(
        `Remove "${courseToDelete}" from your course list? Existing study records will be kept.`
    );

    if (!confirmed) {
        return;
    }

    customCourses = customCourses.filter(
        course => course !== courseToDelete
    );

    saveUserData("customCourses", customCourses);
    if (courseInput.value === courseToDelete) {
        courseInput.value = "";
    }

    displayCourses();

    alert("Course removed successfully. Existing study records were kept.");
});

// ==========================================
// 6. ADD NEW COURSE
// ==========================================

addCourseButton.addEventListener("click", function() {

    const courseName = newCourseInput.value.trim();

    // Check empty input

    if (courseName === "") {

        alert("Please enter a course name!");

        return;

    }

    // Check duplicate courses

    const existingCourses = Array.from(courseInput.options)
        .map(option => option.value.toLowerCase());

    if (existingCourses.includes(courseName.toLowerCase())) {

        alert("This course already exists!");

        return;

    }

    // Save new course

    customCourses.push(courseName);

    saveUserData("customCourses", customCourses);

    // Refresh course dropdown

    displayCourses();

    // Automatically select the new course

    courseInput.value = courseName;

    // Clear input

    newCourseInput.value = "";

    alert("Course added successfully!");

});


// ==========================================
// 7. GENERATE CALENDAR
// ==========================================

function generateCalendar() {

    calendar.innerHTML = "";

    const year = currentDate.getFullYear();

    const month = currentDate.getMonth();

    monthYear.textContent = currentDate.toLocaleString(
        "default",
        {
            month: "long",
            year: "numeric"
        }
    );

    // Weekdays

    const weekdays = [
        "Sun", "Mon", "Tue",
        "Wed", "Thu", "Fri", "Sat"
    ];

    weekdays.forEach(day => {

        const heading = document.createElement("div");

        heading.textContent = day;

        heading.classList.add("weekday");

        calendar.appendChild(heading);

    });

    // First day of month

    const firstDay = new Date(year, month, 1).getDay();

    // Number of days

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Empty spaces

    for (let i = 0; i < firstDay; i++) {

        const empty = document.createElement("div");

        empty.classList.add("empty-day");

        calendar.appendChild(empty);

    }

    // Generate calendar dates

    for (let day = 1; day <= daysInMonth; day++) {

        const date = new Date(year, month, day);

        const dateKey = formatDate(date);

        const dayElement = document.createElement("div");

        dayElement.textContent = day;

        dayElement.classList.add("calendar-day");

        // Today

        if (dateKey === formatDate(new Date())) {

            dayElement.classList.add("today");

        }

        // Completed day

        if (completedDays[dateKey]) {

            dayElement.classList.add("completed");

            dayElement.textContent = day + " ✓";

        }

        // Selected day

        if (dateKey === formatDate(selectedDate)) {

            dayElement.classList.add("selected");

        }

        // Study record indicator

        if (studyRecords[dateKey]?.length > 0) {

            dayElement.classList.add("has-record");

        }

        // Select date

        dayElement.addEventListener("click", function() {

            selectedDate = date;

            updateSelectedDate();

            generateCalendar();

            displayDailyRecords();

        });

        calendar.appendChild(dayElement);

    }

}


// ==========================================
// 8. UPDATE SELECTED DATE
// ==========================================

// UPDATE SELECTED DATE AND COMPLETION BUTTON

function updateSelectedDate() {

    selectedDateText.textContent =
        "Selected Date: " + selectedDate.toDateString();

    const dateKey = formatDate(selectedDate);

    if (completedDays[dateKey]) {

        completeButton.textContent = "Unmark Completed Day";

    } else {

        completeButton.textContent = "Mark Day Completed ✓";

    }

}


// ==========================================
// 9. SAVE STUDY RECORD
// ==========================================

saveButton.addEventListener("click", function() {

    if (!appDataReady || !currentUserId) {
        alert("Your account data is still loading. Please wait a moment and try again.");
        return;
    }

    const course = courseInput.value;

    const hours = Number(hoursInput.value);

    const notes = notesInput.value.trim();

    // Validate course

    if (course === "") {

        alert("Please select a course!");

        return;

    }

    // Validate hours

    if (
        hoursInput.value === "" ||
        !Number.isFinite(hours) ||
        hours < 0 ||
        hours > 24
    ) {

        alert("Enter valid study hours between 0 and 24!");

        return;

    }

    // Validate notes

    if (notes === "") {

        alert("Please enter your study notes!");

        return;

    }

   const dateKey = formatDate(selectedDate);

// Preserve the record information before editing variables reset

const recordDateForSync =
    editingRecordIndex !== null
        ? editingRecordDate
        : dateKey;

const recordIndexForSync = editingRecordIndex;

if (editingRecordIndex !== null) {

    const existingRecord =
        studyRecords[editingRecordDate][editingRecordIndex];

    const updatedRecord = {
        ...existingRecord,
        course: course,
        hours: hours,
        notes: notes
    };

    studyRecords[editingRecordDate][editingRecordIndex] =
        updatedRecord;

    alert("Study record updated successfully!");

    editingRecordIndex = null;
    editingRecordDate = null;

    saveButton.textContent = "Save Study Record";
    cancelEditButton.style.display = "none";

} else {

    // ADD NEW RECORD

    if (!studyRecords[dateKey]) {
        studyRecords[dateKey] = [];
    }

    const newRecord = {
        id: crypto.randomUUID(),
        course: course,
        hours: hours,
        notes: notes
    };

    studyRecords[dateKey].push(newRecord);

}


    // Save information

    saveUserData("studyRecords", studyRecords);
// Synchronize the correct record with Supabase

const recordForSync =
    recordIndexForSync !== null
        ? studyRecords[recordDateForSync][recordIndexForSync]
        : studyRecords[recordDateForSync][
            studyRecords[recordDateForSync].length - 1
        ];

syncStudyRecordToCloud(
    recordDateForSync,
    recordForSync
);
    // Clear inputs

    courseInput.value = "";

    hoursInput.value = "";

    notesInput.value = "";

    alert("Study record saved successfully!");

    displayDailyRecords();

    generateCalendar();

    updateDashboard();

});


// ==========================================
// 10. DISPLAY DAILY RECORDS
// ==========================================

function displayDailyRecords() {

    dailyRecords.innerHTML = "";

    const dateKey = formatDate(selectedDate);

    const records = studyRecords[dateKey] || [];

    const heading = document.createElement("h3");

    heading.textContent = "Courses Studied";

    dailyRecords.appendChild(heading);

    if (records.length === 0) {

        const message = document.createElement("p");

        message.textContent = "No study records for this date.";

        dailyRecords.appendChild(message);

        return;

    }

    records.forEach((record, index) => {

        const card = document.createElement("div");

        card.classList.add("record-card");

        const courseName = document.createElement("h4");

        courseName.textContent = record.course;

        const hours = document.createElement("p");

        hours.textContent = "Study Hours: " + record.hours;

        const notes = document.createElement("p");

        notes.textContent = "Notes: " + record.notes;

        // Delete button
        // EDIT BUTTON

const editButton = document.createElement("button");

editButton.textContent = "Edit";

editButton.addEventListener("click", function() {

    // Remember the selected record

    editingRecordIndex = index;
    editingRecordDate = dateKey;

    // Fill the form with existing information

    courseInput.value = record.course;
    hoursInput.value = record.hours;
    notesInput.value = record.notes;

    // Change button text

    saveButton.textContent = "Update Study Record";
    cancelEditButton.style.display = "inline-block";

    // Move to the form

    document.querySelector(".study-section").scrollIntoView({
        behavior: "smooth"
    });

});

        const deleteButton = document.createElement("button");

        deleteButton.textContent = "Delete Record";

        deleteButton.addEventListener("click", async function() {
            if (!confirm("Delete this study record? This will remove it from your synced devices.")) return;

            const deletedRecordId = record.id;
            const cloudDeleted = await deleteStudyRecordFromCloud(deletedRecordId);
            if (!cloudDeleted) {
                alert("The record was not deleted because cloud synchronization failed. Please try again.");
                return;
            }

            studyRecords[dateKey].splice(index, 1);
            if (studyRecords[dateKey].length === 0) delete studyRecords[dateKey];
            saveUserData("studyRecords", studyRecords);
            displayDailyRecords();
            generateCalendar();
            updateDashboard();
        });

        card.appendChild(courseName);

    card.appendChild(hours);

   card.appendChild(notes);
 
   card.appendChild(editButton);

   card.appendChild(deleteButton);

        dailyRecords.appendChild(card);

    });

}

// ==========================================
// CANCEL STUDY RECORD EDITING
// ==========================================

cancelEditButton.addEventListener("click", function() {

    editingRecordIndex = null;
    editingRecordDate = null;

    courseInput.value = "";
    hoursInput.value = "";
    notesInput.value = "";

    saveButton.textContent = "Save Study Record";

    cancelEditButton.style.display = "none";

});

// ==========================================
// 11. MARK OR UNMARK COMPLETED DAY
// ==========================================

completeButton.addEventListener("click", function() {

    const dateKey = formatDate(selectedDate);

    // If already completed, unmark it

    if (completedDays[dateKey]) {

        delete completedDays[dateKey];

        saveUserData("completedDays", completedDays);

        completeButton.textContent = "Mark Day Completed ✓";

        alert("Completed day has been unmarked.");

    } else {

        // Mark day as completed

        completedDays[dateKey] = true;

        saveUserData("completedDays", completedDays);

        completeButton.textContent = "Unmark Completed Day";

        alert("Congratulations! Study day completed!");

    }

   updateSelectedDate();

generateCalendar();

updateDashboard();

});


// ==========================================
// 12. DASHBOARD STATISTICS
// ==========================================

function updateDashboard() {

    const totalDays = Object.keys(studyRecords).length;

    const completedCount = Object.keys(completedDays).length;

    let totalHours = 0;

    Object.values(studyRecords).forEach(records => {

        records.forEach(record => {

            totalHours += Number(record.hours);

        });

    });

    document.getElementById("totalDays").textContent =
        totalDays;

    document.getElementById("completedDays").textContent =
        completedCount;

    document.getElementById("studyHours").textContent =
        totalHours.toFixed(1);

        updateAnalytics();
}
  // ==========================================
  // STUDY ANALYTICS
// ==========================================

function updateAnalytics() {

    // CALCULATE STUDY STREAK

    let streak = 0;

    let checkDate = new Date();

    const todayKey = formatDate(checkDate);

    // Allow yesterday as the starting point
    // if no record has been saved today.

    if (!studyRecords[todayKey]?.length) {

        checkDate.setDate(checkDate.getDate() - 1);

    }

    while (studyRecords[formatDate(checkDate)]?.length > 0) {

        streak++;

        checkDate.setDate(checkDate.getDate() - 1);

    }

    document.getElementById("currentStreak").textContent =
        streak + (streak === 1 ? " Day" : " Days");


    // WEEKLY STUDY HOURS

    const weeklyChart = document.getElementById("weeklyChart");

    weeklyChart.innerHTML = "";

    const weekDays = [];

    const today = new Date();

    // Get the last seven days

    for (let i = 6; i >= 0; i--) {

        const date = new Date(today);

        date.setDate(today.getDate() - i);

        const dateKey = formatDate(date);

        let hours = 0;

        if (studyRecords[dateKey]) {

            studyRecords[dateKey].forEach(record => {

                hours += Number(record.hours);

            });

        }

        weekDays.push({

            day: date.toLocaleDateString("en", {
                weekday: "short"
            }),

            hours: hours

        });

    }


    // Find maximum hours

    const maxHours = Math.max(
        1,
        ...weekDays.map(day => day.hours)
    );


    // CREATE CHART BARS

    weekDays.forEach(day => {

        const column = document.createElement("div");

        column.classList.add("chart-column");

        const value = document.createElement("small");

        value.textContent = day.hours + "h";

        const bar = document.createElement("div");

        bar.classList.add("chart-bar");

        bar.style.height =
            (day.hours / maxHours * 140) + "px";

        const label = document.createElement("span");

        label.textContent = day.day;

        column.appendChild(value);

        column.appendChild(bar);

        column.appendChild(label);

        weeklyChart.appendChild(column);

    });

}

// ==========================================
// 13. PREVIOUS MONTH
// ==========================================

previousButton.addEventListener("click", function() {

    currentDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() - 1,
        1
    );

    generateCalendar();

});


// ==========================================
// 14. NEXT MONTH
// ==========================================

nextButton.addEventListener("click", function() {

    currentDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() + 1,
        1
    );

    generateCalendar();

});


// ==========================================
// 15. START APPLICATION
// ==========================================

// The authenticated initialization routine renders the application after
// loading this user's local data and cloud settings.
// =================================
// WEEKLY TIMETABLE MANAGEMENT
// =================================

let editingTimetableId = null;

const timetableCourse = document.getElementById("timetableCourse");
const timetableDay = document.getElementById("timetableDay");
const startTime = document.getElementById("startTime");
const endTime = document.getElementById("endTime");
const addTimetable = document.getElementById("addTimetable");
const timetableDisplay = document.getElementById("timetableDisplay");

const weekDays = [
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday"
];

// ADD TIMETABLE ENTRY

addTimetable.addEventListener("click", function () {

    const course = timetableCourse.value.trim();
    const day = timetableDay.value;
    const start = startTime.value;
    const end = endTime.value;

    if (!course || !start || !end) {
        alert("Please fill in all fields.");
        return;
    }

    if (end <= start) {
        alert("End time must be later than start time.");
        return;
    }

    if (editingTimetableId !== null) {

        // UPDATE EXISTING ENTRY

        const entry = timetable.find(
            item => item.id === editingTimetableId
        );

        if (entry) {
            entry.course = course;
            entry.day = day;
            entry.start = start;
            entry.end = end;
        }

        editingTimetableId = null;
        addTimetable.textContent = "Add to Timetable";

        alert("Timetable updated successfully!");

    } else {

        // ADD NEW ENTRY

        const newEntry = {
            id: Date.now(),
            course: course,
            day: day,
            start: start,
            end: end
        };

        timetable.push(newEntry);

        alert("Course added successfully!");
    }

    saveTimetable();
    displayTimetable();

    timetableCourse.value = "";
    startTime.value = "";
    endTime.value = "";

});


// SAVE TIMETABLE

function saveTimetable() {

    saveUserData("timetable", timetable);

}


// DISPLAY TIMETABLE

function displayTimetable() {

    timetableDisplay.innerHTML = "";

    weekDays.forEach(function (day) {

        const dayEntries = timetable
            .filter(entry => entry.day === day)
            .sort((a, b) => a.start.localeCompare(b.start));

        const daySection = document.createElement("div");

        daySection.className = "timetable-day";

        const heading = document.createElement("h3");
        heading.textContent = day;

        daySection.appendChild(heading);

        if (dayEntries.length === 0) {

            const emptyMessage = document.createElement("p");
            emptyMessage.textContent = "No courses scheduled.";

            daySection.appendChild(emptyMessage);

        } else {

            dayEntries.forEach(function (entry) {

                const item = document.createElement("div");

                item.className = "timetable-entry";

                const information = document.createElement("span");

                information.textContent =
                    entry.course + " | " +
                    entry.start + " - " +
                    entry.end;

               // EDIT BUTTON
const editButton = document.createElement("button");

editButton.textContent = "Edit";
editButton.className = "edit-timetable";

editButton.addEventListener("click", function () {
    editTimetableEntry(entry.id);
});


// DELETE BUTTON
const deleteButton = document.createElement("button");

deleteButton.textContent = "Delete";
deleteButton.className = "delete-timetable";

deleteButton.addEventListener("click", function () {
    deleteTimetableEntry(entry.id);
});


// ADD BUTTONS
const buttons = document.createElement("div");

buttons.appendChild(editButton);
buttons.appendChild(deleteButton);

item.appendChild(information);
item.appendChild(buttons);

                daySection.appendChild(item);

            });

        }

        timetableDisplay.appendChild(daySection);

    });

}


// DELETE TIMETABLE ENTRY

function deleteTimetableEntry(id) {

    timetable = timetable.filter(function (entry) {
        return entry.id !== id;
    });

    saveTimetable();

    displayTimetable();

}


// Timetable is rendered by initializeStudySync() after account data loads.


// EDIT TIMETABLE ENTRY
function editTimetableEntry(id) {

    const entry = timetable.find(
        item => item.id === id
    );

    if (!entry) {
        alert("Timetable entry not found!");
        return;
    }

    // Fill the existing form

    timetableCourse.value = entry.course;
    timetableDay.value = entry.day;
    startTime.value = entry.start;
    endTime.value = entry.end;

    // Remember which entry is being edited

    editingTimetableId = id;

    // Change button text

    addTimetable.textContent = "Update Timetable";

    // Move to the timetable form

    document.querySelector(".timetable").scrollIntoView({
        behavior: "smooth"
    });

}
// =====================================
// MONTHLY STUDY REPORT
// =====================================

const reportMonth = document.getElementById("reportMonth");
const generateReport = document.getElementById("generateReport");

const monthlyHours = document.getElementById("monthlyHours");
const monthlyCompletedDays = document.getElementById("monthlyCompletedDays");
const monthlyStudyDays = document.getElementById("monthlyStudyDays");
const mostStudiedCourse = document.getElementById("mostStudiedCourse");

const dailyPerformance = document.getElementById("dailyPerformance");
const monthlySummary = document.getElementById("monthlySummary");


// SET CURRENT MONTH

const reportCurrentDate = new Date();

const currentMonth =
    reportCurrentDate.getFullYear() + "-" +
    String(reportCurrentDate.getMonth() + 1).padStart(2, "0");

reportMonth.value = currentMonth;


// GENERATE REPORT BUTTON

generateReport.addEventListener("click", generateMonthlyReport);


// GENERATE MONTHLY REPORT

function generateMonthlyReport() {

    const selectedMonth = reportMonth.value;

    if (!selectedMonth) {
        alert("Please select a month.");
        return;
    }

    // Get records belonging to selected month

    const monthlyRecords = Object.entries(studyRecords).filter(
        ([date, recordList]) =>
            date.startsWith(selectedMonth) &&
            Array.isArray(recordList) &&
            recordList.length > 0
    );

    let totalHours = 0;
    let studyDays = 0;
    let monthlyCompletedCount = 0;

    const courseHours = {};
    const dailyHours = {};

    monthlyRecords.forEach(([date, recordList]) => {

        studyDays++;

        dailyHours[date] = 0;

        recordList.forEach(record => {

            const hours = Number(record.hours) || 0;

            totalHours += hours;
            dailyHours[date] += hours;

            const course = record.course || "Unknown Course";

            courseHours[course] =
                (courseHours[course] || 0) + hours;

        });

        // Check completed days

        if (completedDays[date])
     {

    monthlyCompletedCount++;

     }

    });


    // FIND MOST STUDIED COURSE

    let topCourse = "None";
    let highestHours = 0;

    Object.entries(courseHours).forEach(([course, hours]) => {

        if (hours > highestHours) {
            highestHours = hours;
            topCourse = course;
        }

    });

    // UPDATE REPORT CARDS

    monthlyHours.textContent = totalHours.toFixed(1) + " hours";

    monthlyCompletedDays.textContent = monthlyCompletedCount;

    monthlyStudyDays.textContent = studyDays;

    mostStudiedCourse.textContent = topCourse;


    // DAILY PERFORMANCE

    dailyPerformance.innerHTML = "";

    const daysInMonth = new Date(
        Number(selectedMonth.substring(0, 4)),
        Number(selectedMonth.substring(5, 7)),
        0
    ).getDate();

    const maximumHours = Math.max(
        ...Object.values(dailyHours),
        1
    );

    for (let day = 1; day <= daysInMonth; day++) {

        const date = selectedMonth + "-" +
            String(day).padStart(2, "0");

        const hours = dailyHours[date] || 0;

        const percentage = (hours / maximumHours) * 100;

        const row = document.createElement("div");

        row.className = "performance-row";

        const information = document.createElement("div");

        information.style.width = "100%";

        const label = document.createElement("p");

        label.textContent = date + " — " + hours.toFixed(1) + " hours";

        const barContainer = document.createElement("div");

        barContainer.className = "performance-bar-container";

        const bar = document.createElement("div");

        bar.className = "performance-bar";

        bar.style.width = percentage + "%";

        barContainer.appendChild(bar);

        information.appendChild(label);
        information.appendChild(barContainer);

        row.appendChild(information);

        dailyPerformance.appendChild(row);

    }


    // MONTHLY SUMMARY

    if (studyDays === 0) {

        monthlySummary.textContent =
            "No study records found for this month. Start recording your study activities!";

    } 
    else {

        monthlySummary.textContent =
            "You studied for " + totalHours.toFixed(1) +
            " hours across " + studyDays +
            " days. You completed " + monthlyCompletedCount +
            " days. Your most-studied course was " +
            topCourse + ".";

    }

}


// Monthly report is generated after authenticated data loads.
let completedDaysCount = 0;

// ==========================================
// SEARCH STUDY RECORDS
// ==========================================

function searchStudyRecords() {

    const query = searchInput.value.trim().toLowerCase();

    searchResults.innerHTML = "";

    if (query === "") {
        searchResults.textContent = "Enter a course, topic, or date to search.";
        return;
    }

    let matchCount = 0;

    Object.entries(studyRecords)
        .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
        .forEach(([date, records]) => {

            records.forEach(record => {

                const course = String(record.course || "");
                const notes = String(record.notes || "");

                if (
                    date.toLowerCase().includes(query) ||
                    course.toLowerCase().includes(query) ||
                    notes.toLowerCase().includes(query)
                ) {

                    matchCount++;

                    const result = document.createElement("div");
                    result.className = "search-result";

                    const title = document.createElement("h4");
                    title.textContent = course;

                    const dateText = document.createElement("p");
                    dateText.textContent = "Date: " + date;

                    const hoursText = document.createElement("p");
                    hoursText.textContent = "Study Hours: " + record.hours;

                    const notesText = document.createElement("p");
                    notesText.textContent = "Notes: " + notes;

                    const viewButton = document.createElement("button");
                    viewButton.textContent = "View This Day";

                    viewButton.addEventListener("click", function () {

                        const [year, month, day] = date.split("-").map(Number);

                        selectedDate = new Date(year, month - 1, day);
                        currentDate = new Date(year, month - 1, 1);

                        updateSelectedDate();
                        generateCalendar();
                        displayDailyRecords();

                        document.querySelector(".study-section")
                            .scrollIntoView({ behavior: "smooth" });

                    });

                    result.append(
                        title,
                        dateText,
                        hoursText,
                        notesText,
                        viewButton
                    );

                    searchResults.appendChild(result);
                }

            });

        });

    if (matchCount === 0) {
        searchResults.textContent = "No matching study records found.";
    }
}


// SEARCH BUTTON

searchButton.addEventListener("click", searchStudyRecords);


// PRESS ENTER TO SEARCH

searchInput.addEventListener("keydown", function(event) {

    if (event.key === "Enter") {
        searchStudyRecords();
    }

});


// CLEAR SEARCH

clearSearchButton.addEventListener("click", function() {

    searchInput.value = "";
    searchResults.innerHTML = "";

});
// ==========================================
// EXPORT STUDYTRACK BACKUP
// ==========================================

function exportStudyTrackBackup() {

    const backupData = {

        studyRecords: studyRecords,
        completedDays: completedDays,
        customCourses: customCourses,
        timetable: timetable,

        backupDate: new Date().toISOString()

    };

    const backupJSON = JSON.stringify(backupData, null, 4);

    const blob = new Blob(
        [backupJSON],
        { type: "application/json" }
    );

    const downloadLink = document.createElement("a");

    downloadLink.href = URL.createObjectURL(blob);

    downloadLink.download = "StudyTrack_Backup.json";

    downloadLink.click();

    URL.revokeObjectURL(downloadLink.href);

    backupMessage.textContent = "Backup exported successfully!";
}


// EXPORT BUTTON

exportBackupButton.addEventListener("click", exportStudyTrackBackup);

// ==========================================
// IMPORT STUDYTRACK BACKUP
// ==========================================

function importStudyTrackBackup() {

    const file = importBackupFile.files[0];

    if (!file) {
        backupMessage.textContent = "Please select a backup file.";
        return;
    }

    const reader = new FileReader();

    reader.onload = function(event) {

        try {

            const backupData = JSON.parse(event.target.result);

            // Validate backup data

            if (
                !backupData.studyRecords ||
                !backupData.completedDays ||
                !Array.isArray(backupData.customCourses) ||
                !backupData.timetable
            ) {
                throw new Error("Invalid backup file.");
            }

            const confirmImport = confirm(
                "Importing this backup will replace your current study data. Continue?"
            );

            if (!confirmImport) {
                return;
            }

            // Restore data

            if (!appDataReady || !currentUserId) {
                throw new Error("Your account data is still loading. Please try again.");
            }

            studyRecords = backupData.studyRecords;
            completedDays = backupData.completedDays;
            customCourses = backupData.customCourses;
            timetable = backupData.timetable;
            ensureRecordIds();
            saveUserData("studyRecords", studyRecords);
            saveUserData("completedDays", completedDays);
            saveUserData("customCourses", customCourses);
            saveUserData("timetable", timetable);

            backupMessage.textContent = "Backup imported successfully!";

            // Refresh application

            location.reload();

        } catch (error) {

            backupMessage.textContent =
                "Invalid backup file. Please select a valid StudyTrack backup.";

        }

    };

    reader.readAsText(file);
}


// IMPORT BUTTON

importBackupButton.addEventListener(
    "click",
    importStudyTrackBackup
);
// ==========================================
// REGISTER STUDYTRACK SERVICE WORKER
// ==========================================

if ("serviceWorker" in navigator) {

    window.addEventListener("load", () => {

        navigator.serviceWorker.register("./sw.js")

            .then((registration) => {
                console.log(
                    "StudyTrack Service Worker registered:",
                    registration.scope
                );
            })

            .catch((error) => {
                console.error(
                    "Service Worker registration failed:",
                    error
                );
            });

    });

}// ==========================================
// PROFILE DROPDOWN AND LOGOUT
// ==========================================

const profileTrigger = document.getElementById("profileTrigger");
const profileDropdown = document.getElementById("profileDropdown");
const dashboardUser = document.getElementById("dashboardUser");

if (profileTrigger && profileDropdown && dashboardUser) {

    // Open and close dropdown
    profileTrigger.addEventListener("click", function (event) {
        event.stopPropagation();
        profileDropdown.classList.toggle("show");
    });

    // Close when clicking outside
    document.addEventListener("click", function (event) {
        if (!dashboardUser.contains(event.target)) {
            profileDropdown.classList.remove("show");
        }
    });

    // Close when pressing Escape
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            profileDropdown.classList.remove("show");
        }
    });

}

// LOGOUT
const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async function () {

        const { error } = await window.studyTrackSupabase.auth.signOut();

        if (error) {
            alert("Logout failed: " + error.message);
            return;
        }

        window.location.replace("login.html");
    });
}
// ==========================================
// LOAD USER PROFILE ON DASHBOARD
// ==========================================

async function loadDashboardProfile() {
    console.log("Checking Supabase client:", window.studyTrackSupabase);
    const supabaseClient = window.studyTrackSupabase;

    const { data: { user }, error: userError } =
        await supabaseClient.auth.getUser();

    if (userError || !user) {
        console.error("Unable to get user:", userError);
        return;
    }

    const { data, error } = await supabaseClient
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("id", user.id)
        .maybeSingle();

    if (error) {
        console.error("Profile loading error:", error);
        return;
    }

    document.getElementById("dashboardUserName").textContent =
        data?.full_name || "Student";

    if (data?.avatar_url) {
        const { data: imageData, error: imageError } =
            await supabaseClient.storage
                .from("profile-avatars")
                .createSignedUrl(data.avatar_url, 3600);

        if (!imageError && imageData) {
            document.getElementById("dashboardAvatar").src =
                imageData.signedUrl;
        }
    }
}

loadDashboardProfile();
