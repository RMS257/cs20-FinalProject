'use strict';

const { readFile } = require('node:fs/promises');
const path = require('node:path');
const classes = require('./classes.json');
const reviews = require('./views/reviews.json');

const pages = {
    index: 'Home', about: 'About', destination: 'Explore', classes: 'Classes',
    membership: 'Memberships', reviews: 'Reviews', faq: 'FAQ', contact: 'Contact Us',
    planner: 'Workout Planner', workout: 'Workout Log'
};
const routes = new Map([['/', 'index'], ['/explore', 'destination']]);
for (const page of Object.keys(pages)) {
    routes.set('/' + page, page);
    routes.set('/' + page + '.html', page); // Keep existing bookmarks and links working.
}

const topPages = ['about', 'destination', 'classes', 'membership', 'reviews', 'planner', 'workout'];
const footerPages = Object.keys(pages);
const days = ['All', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const htmlChars = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => htmlChars[char]);
}

function links(names, current) {
    return names.map(page =>
        '<a href="' + page + '.html"' + (page === current ? ' aria-current="page"' : '') + '>' + pages[page] + '</a>'
    ).join('\n');
}

function logo() {
    return '<a class="logo" href="index.html" aria-label="FORGE Fitness home">' +
        '<span class="logo-mark" aria-hidden="true">F</span><span>FORGE<span class="logo-word">FITNESS</span></span></a>';
}

function layout({ page, head, main, scripts }) {
    return '<!DOCTYPE html>\n<html lang="en">\n<head>\n' +
        '<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
        '<link rel="stylesheet" href="style.css">\n' + head + '\n</head>\n<body>\n' +
        '<a class="skip-link" href="#main">Skip to content</a>\n' +
        '<header class="site-header"><div class="container header-inner">' + logo() +
        '<nav class="main-nav" aria-label="Main navigation">' + links(topPages, page) + '</nav>' +
        '<a class="button" href="destination.html#visit">Plan a Visit ↗</a></div></header>\n' +
        main + '\n<footer class="site-footer"><div class="container footer-top">' +
        '<div>' + logo() + '<p>Make room for a stronger you.</p></div>' +
        '<nav class="footer-nav" aria-label="Footer navigation">' + links(footerPages, page) + '</nav></div>' +
        '<div class="container footer-bottom"><p>© 2026 FORGE Fitness · Fictional student project</p>' +
        '<p class="image-credit">Photography: <a href="https://unsplash.com/">Unsplash</a></p></div></footer>\n' +
        scripts + '\n</body>\n</html>\n';
}

function classFilter(current) {
    const options = days.map(day => '<option value="' + day + '"' + (day === current ? ' selected' : '') +
        '>' + (day === 'All' ? 'All Days' : day) + '</option>').join('');
    return '<form method="get" action="classes.html" class="day-filter">' +
        '<label for="dayFilter">Filter by Day</label><select id="dayFilter" name="day">' +
        options + '</select><button class="button button-outline" type="submit">Filter</button></form>';
}

function classCards(current) {
    const rows = classes.filter(item => current === 'All' || item.day === current);
    return rows.map(item => '<article class="card class-card">' +
        '<span class="class-day">' + escapeHtml(item.day) + '</span>' +
        '<h3>' + escapeHtml(item.name) + '</h3>' +
        '<p class="class-detail">Time: ' + escapeHtml(item.time) + '</p>' +
        '<p class="class-detail">Duration: ' + escapeHtml(item.duration) + ' minutes</p>' +
        '<hr class="class-divider"><p class="trainer-name">Coach ' + escapeHtml(item.trainer) + '</p>' +
        '</article>').join('\n') || '<p>No classes available for this day.</p>';
}

function reviewCards() {
    return reviews.map(item => '<article class="card review-card">' +
        '<div class="review-stars" aria-label="' + item.rating + ' out of 5">' + '★'.repeat(item.rating) + '</div>' +
        '<p class="review-text">“' + escapeHtml(item.review) + '”</p>' +
        '<hr class="review-divider"><p class="review-name">' + escapeHtml(item.name) + '</p>' +
        '<p class="review-membership">' + escapeHtml(item.membership) + '</p></article>').join('\n');
}

async function renderPage(route, searchParams) {
    const page = routes.get(route);
    if (!page) return null;
    const template = await readFile(path.join(__dirname, 'views', page + '.html'), 'utf8');
    const [head, view] = template.split('<!-- FORGE_MAIN -->');
    let [main, scripts] = view.split('<!-- FORGE_SCRIPTS -->');
    if (page === 'classes') {
        const day = searchParams.get('day');
        const selected = days.includes(day) ? day : 'All';
        main = main.replace('<!-- FORGE_CLASS_FILTER -->', classFilter(selected))
            .replace('<!-- FORGE_CLASS_CARDS -->', classCards(selected));
    }
    if (page === 'reviews') main = main.replace('<!-- FORGE_REVIEW_CARDS -->', reviewCards());
    return layout({ page, head, main, scripts });
}

module.exports = { renderPage };
