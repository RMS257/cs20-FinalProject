'use strict';

const forgeRoutines = Object.freeze({
    push: [
        [73, 'Bench Press'], [687, 'Overhead Press'], [1551, 'Push-Up'],
        [194, 'Dips'], [348, 'Lateral Raise'], [308, 'Incline Dumbbell Fly'],
        [1185, 'Triceps Pushdown'], [1378, 'Single-Arm Cable Lateral Raise']
    ],
    pull: [
        [475, 'Pull-ups'], [2762, 'Bent Over Row'], [1931, 'Dumbbell Curl'],
        [355, 'Lat Pulldown'], [272, 'Hammer Curl'], [1725, 'Seated Machine Row'],
        [828, 'Incline Bench Reverse Fly'], [2766, 'Suspension Face Pull']
    ],
    legs: [
        [507, 'Romanian Deadlift'], [984, 'Lunges'], [458, 'Plank'],
        [1801, 'Barbell Squat'], [203, 'Goblet Squat'], [371, 'Leg Press'],
        [622, 'Standing Calf Raise'], [167, 'Crunch']
    ]
});

if (typeof module !== 'undefined') module.exports = forgeRoutines;
