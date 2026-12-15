'use strict';

const routine = document.querySelector('#routine');
const exercise = document.querySelector('#exercise');
const selected = document.querySelector('#selected-exercise');
const details = document.querySelector('#details');
const lookup = document.querySelector('#lookup');
const historyList = document.querySelector('#history');
const status = document.querySelector('#log-status');
const reps = document.querySelector('#reps');
const weight = document.querySelector('#weight');
const addButton = document.querySelector('#log-form button');
const saveWorkout = document.querySelector('#save-workout');
const draftList = document.querySelector('#draft-sets');
const lastTime = document.querySelector('#last-time');
const historyMode = document.querySelector('#history-mode');
const memberPanel = document.querySelector('#member-panel');
const memberGuest = document.querySelector('#member-guest');
const memberNote = document.querySelector('#member-note');
const memberStatus = document.querySelector('#member-status');
const signOut = document.querySelector('#member-sign-out');
const legacyKey = 'forge-demo-sets-v1';
const workoutKey = 'forge-demo-workouts-v1';
const historyEndpoint = '/api/workouts/sessions';
let lookupVersion = 0;
let olderSets = [];
let workouts = [];
let draft = [];
let requestId = null;
let isSaving = false;
let storage = null;
let member = null;
let accountsEnabled = false;
let authBusy = false;

function readSaved(key) {
    const rows = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(rows)) throw new Error('Invalid saved history');
    return rows;
}

async function loadHistory() {
    try {
        const response = await fetch(historyEndpoint);
        if (!response.ok) throw new Error('History unavailable');
        const data = await response.json();
        if (data.storage === 'mongodb') {
            workouts = data.workouts;
            olderSets = data.sets;
            accountsEnabled = Boolean(data.accountsEnabled);
            member = data.member || null;
            historyMode.textContent = member
                ? 'Showing workouts saved to your account.'
                : 'Guest history is saved to MongoDB for this browser. Sign in to keep a separate member history.';
        } else if (data.storage === 'browser') {
            workouts = readSaved(workoutKey);
            olderSets = readSaved(legacyKey);
            historyMode.textContent = 'Browser-only demo. Your workouts stay in this browser.';
        } else {
            throw new Error('Unknown storage mode');
        }
        storage = data.storage;
    } catch {
        historyMode.textContent = 'Workout history is unavailable. Reload to try again.';
    }
    renderMember();
    renderHistory();
    renderDraft();
    renderLastTime();
}

function setResult(set) {
    const unit = String(set.id) === '458' ? 'seconds' : 'reps';
    return set.reps + ' ' + unit + (set.weight === 0 ? ' at bodyweight' : ' at ' + set.weight + ' lb');
}

function renderLastTime() {
    const id = exercise.value;
    const fromWorkout = workouts.find(workout => workout.sets.some(set => String(set.id) === id));
    const set = fromWorkout?.sets.filter(item => String(item.id) === id).at(-1) ||
        olderSets.find(item => String(item.id) === id);
    lastTime.textContent = set ? 'Last time: ' + setResult(set) : 'No previous set for this exercise.';
}

function resetDetails() {
    lookupVersion++;
    lookup.disabled = false;
    details.replaceChildren();
    selected.textContent = exercise.selectedOptions[0].text;
    reps.max = exercise.value === '458' ? '600' : '200';
    reps.value = exercise.value === '458' ? '30' : '10';
    renderLastTime();
}

function setRoutine() {
    exercise.replaceChildren(...forgeRoutines[routine.value].map(([id, name]) => new Option(name, id)));
    resetDetails();
}

function renderHistory() {
    historyList.replaceChildren();
    if (!workouts.length && !olderSets.length) {
        const empty = document.createElement('li');
        empty.textContent = 'No workouts saved yet.';
        historyList.append(empty);
        return;
    }
    for (const workout of workouts.slice(0, 20)) {
        const item = document.createElement('li');
        const fold = document.createElement('details');
        const summary = document.createElement('summary');
        fold.className = 'history-session';
        const date = new Date(workout.createdAt).toLocaleDateString(undefined,
            { month: 'short', day: 'numeric', year: 'numeric' });
        const name = document.createElement('span');
        name.className = 'history-name';
        name.textContent = workout.name;
        const meta = document.createElement('span');
        meta.className = 'history-meta';
        meta.textContent = date + ' · ' + workout.sets.length + (workout.sets.length === 1 ? ' set' : ' sets');
        summary.append(name, meta);

        const contents = document.createElement('div');
        contents.className = 'history-groups';
        const exercises = new Map();
        for (const set of workout.sets) {
            const id = String(set.id);
            if (!exercises.has(id)) exercises.set(id, []);
            exercises.get(id).push(set);
        }
        for (const sets of exercises.values()) {
            const group = document.createElement('section');
            const heading = document.createElement('h3');
            heading.textContent = sets[0].name;
            const rows = document.createElement('ol');
            for (const set of sets) {
                const row = document.createElement('li');
                row.textContent = setResult(set);
                rows.append(row);
            }
            group.append(heading, rows);
            contents.append(group);
        }
        fold.append(summary, contents);
        item.append(fold);
        historyList.append(item);
    }
    if (olderSets.length) {
        const item = document.createElement('li');
        const fold = document.createElement('details');
        const heading = document.createElement('summary');
        heading.textContent = 'Previously logged individual sets';
        const list = document.createElement('ul');
        for (const set of olderSets.slice(0, 20)) {
            const row = document.createElement('li');
            row.textContent = set.name + ' · ' + setResult(set);
            list.append(row);
        }
        fold.append(heading, list);
        item.append(fold);
        historyList.append(item);
    }
}

function renderDraft() {
    draftList.replaceChildren();
    routine.disabled = draft.length > 0;
    addButton.disabled = !storage || isSaving || authBusy || draft.length >= 30;
    saveWorkout.disabled = !storage || isSaving || authBusy || !draft.length;
    if (!draft.length) {
        const row = document.createElement('li');
        row.textContent = 'Add a set to start your workout.';
        draftList.append(row);
        return;
    }
    draft.forEach((set, index) => {
        const row = document.createElement('li');
        const line = document.createElement('span');
        line.textContent = set.name + ' · ' + setResult(set);
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'remove-set';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove set ' + (index + 1) + ': ' + set.name);
        remove.disabled = isSaving;
        remove.addEventListener('click', () => {
            draft.splice(index, 1);
            requestId = null;
            renderDraft();
            addButton.focus();
        });
        row.append(line, remove);
        draftList.append(row);
    });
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
        for (const [label, values] of [['Target muscles', data.muscles], ['Secondary muscles', data.secondaryMuscles], ['Equipment', data.equipment]]) {
            const line = document.createElement('p');
            line.textContent = label + ': ' + (values.join(', ') || 'Not listed');
            details.append(line);
        }
        const diagram = document.createElement('div');
        forgeMuscleDiagram.render(diagram, data.primaryIds, data.secondaryIds);
        details.append(diagram);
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

document.querySelector('#log-form').addEventListener('submit', event => {
    event.preventDefault();
    if (addButton.disabled) return;
    draft.push({
        id: Number(exercise.value),
        name: exercise.selectedOptions[0].text,
        reps: reps.valueAsNumber,
        weight: weight.valueAsNumber
    });
    requestId = null;
    renderDraft();
    status.textContent = 'Set added. Save the workout when you’re done.';
});

saveWorkout.addEventListener('click', async () => {
    if (saveWorkout.disabled) return;
    isSaving = true;
    renderDraft();
    status.textContent = 'Saving workout…';
    const name = routine.selectedOptions[0].text;
    try {
        requestId ||= crypto.randomUUID();
        const data = { requestId, routine: routine.value, sets: draft };
        let workout;
        if (storage === 'mongodb') {
            const response = await fetch(historyEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Forge-Member': member?.username || '!guest' },
                body: JSON.stringify(data)
            });
            if (response.status === 409) {
                status.textContent = 'Your sign-in changed. Reload before saving this workout.';
                return;
            }
            if (!response.ok) throw new Error('Workout save failed');
            workout = (await response.json()).workout;
        } else {
            workout = { ...data, name, createdAt: new Date().toISOString() };
            const updated = [workout, ...workouts.filter(item => item.requestId !== requestId)].slice(0, 100);
            localStorage.setItem(workoutKey, JSON.stringify(updated));
        }
        workouts = [workout, ...workouts.filter(item => item.requestId !== requestId)].slice(0, 20);
        draft = [];
        requestId = null;
        renderHistory();
        historyList.querySelector('details')?.setAttribute('open', '');
        renderLastTime();
        status.textContent = 'Workout saved. Open it again under Workout history.';
    } catch {
        status.textContent = 'Couldn’t confirm the save. Your sets are still here; try saving again.';
    } finally {
        isSaving = false;
        renderDraft();
    }
});


function renderMember() {
    memberPanel.hidden = !accountsEnabled;
    memberGuest.hidden = Boolean(member);
    signOut.hidden = !member;
    memberNote.textContent = member
        ? 'Signed in as ' + member.username + '.'
        : 'Sign in to find your account’s workouts on another device. Guest workouts stay separate.';
    for (const button of memberPanel.querySelectorAll('button')) button.disabled = authBusy;
}

async function changeMember(action, fields, form) {
    if (authBusy) return;
    if (draft.length || isSaving) {
        memberStatus.textContent = 'Save or remove your current sets before switching accounts.';
        return;
    }
    authBusy = true;
    memberStatus.textContent = 'Please wait…';
    renderMember();
    renderDraft();
    try {
        const response = await fetch('/api/members/' + action, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields)
        });
        const data = await response.json();
        if (!response.ok) {
            memberStatus.textContent = data.error || 'Member sign-in is temporarily unavailable.';
            return;
        }
        form?.reset();
        storage = null;
        workouts = [];
        olderSets = [];
        member = data.member;
        memberGuest.open = false;
        renderHistory();
        renderLastTime();
        await loadHistory();
        memberStatus.textContent = action === 'sign-out' ? 'Signed out.' : 'Signed in.';
        (member ? signOut : memberGuest.querySelector('summary')).focus();
    } catch {
        memberStatus.textContent = 'Could not confirm this change. Reload to check your sign-in status.';
    } finally {
        authBusy = false;
        renderMember();
        renderDraft();
    }
}

for (const action of ['sign-in', 'sign-up']) {
    const form = document.querySelector('#' + action + '-form');
    form.addEventListener('submit', event => {
        event.preventDefault();
        const data = new FormData(form);
        changeMember(action, { username: data.get('username'), password: data.get('password') }, form);
    });
}

signOut.addEventListener('click', () => changeMember('sign-out', {}));

const fromPlan = new URLSearchParams(location.search).get('exercise');
const planRoutine = Object.keys(forgeRoutines).find(key => forgeRoutines[key].some(([id]) => String(id) === fromPlan));
if (planRoutine) routine.value = planRoutine;
setRoutine();
if (planRoutine) {
    exercise.value = fromPlan;
    resetDetails();
    lookup.click();
}
renderDraft();
loadHistory();
