'use strict';

const planForm = document.querySelector('#plan-form');
const planResult = document.querySelector('#plan-result');
const planStatus = document.querySelector('#plan-status');
const revise = document.querySelector('#revise-plan');
const noteField = document.querySelector('#plan-note');
let current = [];
let currentGear = [];
let busy = false;

function element(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}

function renderPlan(days) {
    const cards = days.map((day, i) => {
        const card = element('article', '');
        card.className = 'card';
        const heading = 'Day ' + (i + 1) + (day.focusLabel ? ' · ' + day.focusLabel : '');
        card.append(element('h2', heading), element('p', 'About ' + day.minutes + ' min, including warm-up and rest'));
        const list = element('ul', '');
        for (const item of day.exercises) {
            const line = element('li', '');
            const link = element('a', item.name);
            link.href = 'workout.html?exercise=' + encodeURIComponent(item.id);
            link.title = 'View muscles and log this exercise';
            line.append(link, document.createTextNode(' · ' + item.sets + ' sets × ' + item.target));
            list.append(line);
        }
        card.append(list);
        return card;
    });
    planResult.replaceChildren(...cards);
}

planForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(planForm);
    const isRevision = event.submitter?.value === 'revise';
    const spec = {
        days: Number(form.get('days')), minutes: Number(form.get('minutes')), level: form.get('level'),
        focus: form.getAll('focus'), context: form.get('context'), gear: isRevision ? currentGear : [],
        previous: isRevision ? current : []
    };
    if (!spec.focus.length) { planStatus.textContent = 'Choose at least one focus area.'; return; }
    busy = true;
    const buttons = [...planForm.querySelectorAll('button')];
    buttons.forEach(button => { button.disabled = true; });
    planStatus.textContent = isRevision ? 'Updating your plan…' : 'Building your plan…';
    try {
        const response = await fetch('/api/planner', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec)
        });
        const result = await response.json();
        if (!response.ok) { planStatus.textContent = result.error; return; }
        const next = result.days.map(day => day.exercises.map(e => e.id));
        const changed = next.filter((day, i) => JSON.stringify(day) !== JSON.stringify(current[i])).length;
        renderPlan(result.days);
        current = next;
        currentGear = result.gear;
        if (isRevision) noteField.value = '';
        noteField.placeholder = 'Example: I no longer have a bench. Push-ups are okay.';
        revise.hidden = false;
        planStatus.textContent = result.mode === 'template' ? 'Template plan. Uses available gear and recognized exclusions, but may not follow every preference.'
            : isRevision ? 'AI updated the plan. ' + changed + ' session(s) changed.'
            : 'AI-generated plan checked against the FORGE catalog.';
    } catch {
        planStatus.textContent = 'FORGE could not reach the planner. Your current plan is unchanged.';
    } finally {
        busy = false;
        buttons.forEach(button => { button.disabled = false; });
    }
});
