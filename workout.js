'use strict';

const routines = {
    push: [[73, 'Bench Press'], [687, 'Overhead Press'], [1551, 'Push-Up']],
    pull: [[475, 'Pull-ups'], [2762, 'Bent Over Row'], [1931, 'Dumbbell Curl']],
    legs: [[507, 'Romanian Deadlift'], [984, 'Lunges'], [458, 'Plank']]
};

const routine = document.querySelector('#routine');
const exercise = document.querySelector('#exercise');
const selected = document.querySelector('#selected-exercise');
const details = document.querySelector('#details');
const lookup = document.querySelector('#lookup');
const historyList = document.querySelector('#history');
const status = document.querySelector('#log-status');
const reps = document.querySelector('#reps');
const weight = document.querySelector('#weight');
const saveButton = document.querySelector('#log-form button');
const historyMode = document.querySelector('#history-mode');
const storageKey = 'forge-demo-sets-v1';
let lookupVersion = 0;
let attempts = [];
let historyReadable = true;
let storage = null;

async function loadHistory() {
    try {
        const response = await fetch('/api/workouts');
        if (!response.ok) throw new Error('History unavailable');
        const data = await response.json();
        storage = data.storage;
        if (storage === 'mongodb') {
            attempts = data.sets;
            historyMode.textContent = 'Saved to MongoDB for this browser. Member sign-in isn’t built yet.';
        } else if (storage === 'browser') {
            historyMode.textContent = 'Browser-only demo. MongoDB is not configured.';
            const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
            if (!Array.isArray(saved)) throw new Error('Unexpected history');
            attempts = saved;
        } else {
            throw new Error('Unknown storage mode');
        }
        saveButton.disabled = false;
    } catch {
        historyReadable = false;
        historyMode.textContent = 'Workout history is unavailable. Reload to try again.';
    }
    renderHistory();
}

function resetDetails() {
    lookupVersion++;
    lookup.disabled = false;
    details.replaceChildren();
    selected.textContent = exercise.selectedOptions[0].text;
    reps.max = exercise.value === '458' ? '600' : '200';
    reps.value = exercise.value === '458' ? '30' : '10';
}

function setRoutine() {
    exercise.replaceChildren(...routines[routine.value].map(([id, name]) => new Option(name, id)));
    resetDetails();
}

function renderHistory() {
    historyList.replaceChildren();
    if (!historyReadable || !attempts.length) {
        const empty = document.createElement('li');
        empty.textContent = historyReadable ? 'No sets logged yet.' : 'Saved history could not be read.';
        historyList.append(empty);
        return;
    }
    for (const set of attempts.slice(0, 20)) {
        const entry = document.createElement('li');
        const unit = set.id === '458' ? 'seconds' : 'reps';
        entry.textContent = set.name + ' · ' + set.reps + ' ' + unit + ' · ' + set.weight + ' lb';
        historyList.append(entry);
    }
}

routine.addEventListener('change', setRoutine);
exercise.addEventListener('change', resetDetails);

lookup.addEventListener('click', async () => {
    const version = ++lookupVersion;
    lookup.disabled = true;
    details.textContent = 'Loading exercise details…';

    try {
        const response = await fetch('/api/exercises/' + exercise.value);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (version !== lookupVersion) return;

        details.replaceChildren();
        for (const [label, values] of [['Target muscles', data.muscles], ['Equipment', data.equipment]]) {
            const line = document.createElement('p');
            line.textContent = label + ': ' + (values.join(', ') || 'Not listed');
            details.append(line);
        }
        const source = document.createElement('a');
        source.href = data.source;
        source.textContent = 'Source: wger';
        details.append(source);
    } catch {
        if (version === lookupVersion) {
            details.textContent = 'Exercise details are unavailable. You can still log a set.';
        }
    } finally {
        if (version === lookupVersion) lookup.disabled = false;
    }
});

document.querySelector('#log-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!historyReadable || saveButton.disabled) return;

    const set = {
        id: Number(exercise.value),
        reps: reps.valueAsNumber,
        weight: weight.valueAsNumber
    };
    saveButton.disabled = true;
    status.textContent = 'Saving…';
    try {
        if (storage === 'mongodb') {
            const response = await fetch('/api/workouts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(set)
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error);
            attempts = [data.set, ...attempts].slice(0, 20);
        } else {
            const entry = { ...set, id: String(set.id), name: exercise.selectedOptions[0].text };
            const updated = [entry, ...attempts].slice(0, 100);
            localStorage.setItem(storageKey, JSON.stringify(updated));
            attempts = updated;
        }
        renderHistory();
        status.textContent = 'Set saved.';
    } catch {
        status.textContent = storage === 'mongodb'
            ? 'Set was not confirmed. Reload to check history before trying again.'
            : 'This browser could not save your set.';
    } finally {
        saveButton.disabled = false;
    }
});

setRoutine();
loadHistory();
