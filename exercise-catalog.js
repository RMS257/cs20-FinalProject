'use strict';

const forgeRoutines = Object.freeze({
    push: [
        [73, 'Bench Press'], [687, 'Overhead Press'], [1551, 'Push-Up'],
        [194, 'Dips'], [348, 'Lateral Raise'], [308, 'Incline Dumbbell Fly'],
        [1185, 'Triceps Pushdown'], [1378, 'Single-Arm Cable Lateral Raise'],
        [1218, "Knee Push-Up"], [1084, "Dumbbell Floor Press"], [20, "Arnold Press"],
        [655, "Dumbbell Triceps Kickback"], [129, "Machine Chest Press"], [2684, "Triceps Push-Up"],
        [351, "Lateral-to-Front Raise"]
    ],
    pull: [
        [475, 'Pull-ups'], [2762, 'Bent Over Row'], [1931, 'Dumbbell Curl'],
        [355, 'Lat Pulldown'], [272, 'Hammer Curl'], [1725, 'Seated Machine Row'],
        [828, 'Incline Bench Reverse Fly'], [2766, 'Suspension Face Pull'],
        [152, "Chin-Up"], [81, "Single-Arm Dumbbell Row"], [2669, "Two-Arm Dumbbell Row"],
        [628, "Straight-Arm Cable Pulldown"], [495, "Dumbbell Reverse Curl"], [636, "Superman"],
        [1709, "Standing Cable Reverse Fly"]
    ],
    legs: [
        [507, 'Romanian Deadlift'], [984, 'Lunges'], [458, 'Plank'],
        [1801, 'Barbell Squat'], [203, 'Goblet Squat'], [371, 'Leg Press'],
        [622, 'Standing Calf Raise'], [167, 'Crunch'],
        [265, "Glute Bridge"], [1312, "Bodyweight Squat"], [1572, "Bird Dog"],
        [294, "Barbell Hip Thrust"], [364, "Machine Leg Curl"], [1366, "Dumbbell Split Squat"],
        [1740, "Single-Leg Glute Bridge"]
    ]
});

if (typeof module !== 'undefined') module.exports = forgeRoutines;
