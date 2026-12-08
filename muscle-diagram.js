'use strict';

const forgeMuscleDiagram = (() => {
    const ns = 'http://www.w3.org/2000/svg';
    // Draw the left half of each region; mirror it for the right.
    const regions = {
        front: [
            [2, 'M40 35 Q32 35 30 42 L26 49 Q30 52 35 49 L41 43Z'],
            [4, 'M40 39 Q44 36 54 39 L54 53 Q47 57 37 50Z'],
            [1, 'M30 51 Q33 52 35 52 L30 67 Q27 72 24 69 L27 56Z'],
            [13, 'M26 65 Q28 70 31 66 L27 77 L23 78 Z'],
            [3, 'M37 52 Q40 55 44 56 L43 62 L36 61Z'],
            [14, 'M36 62 L44 63 L45 76 L42 80 L37 74Z'],
            [6, 'M46 56 Q50 57 54 56 L54 79 Q50 78 46 76Z'],
            [10, 'M39 86 Q46 88 53 88 L51 110 Q49 120 44 124 Q39 115 38 102Z']
        ],
        back: [
            [9, 'M43 34 L54 31 L54 62 L47 54 L38 40Z'],
            [5, 'M32 47 Q35 50 35 54 L30 69 Q26 72 24 68 L27 54Z'],
            [12, 'M39 46 L47 56 L54 66 L54 76 L43 70 L36 57Z'],
            [8, 'M38 77 Q47 77 54 80 L54 91 Q47 96 38 90Z'],
            [11, 'M39 93 Q45 97 53 93 L51 111 L46 123 L41 115 Z'],
            [7, 'M43 123 Q48 122 50 125 L48 139 Q44 145 41 139 L42 128Z'],
            [15, 'M41 138 Q44 142 48 139 L46 155 L42 155Z']
        ]
    };

    function element(name, attributes = {}) {
        const node = document.createElementNS(ns, name);
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
        return node;
    }

    function view(side, primary, secondary) {
        const figure = document.createElement('div');
        figure.className = 'muscle-view';
        const svg = element('svg', { viewBox: '0 0 110 170', 'aria-hidden': 'true' });
        const halves = element('g');
        halves.append(element('path', {
            d: 'M55 7 Q44 7 44 19 Q44 25 50 29 L50 32 L38 35 Q30 35 27 43 L22 60 L19 75 L15 91 Q15 95 19 95 L22 89 L24 81 L30 68 L35 56 L36 68 Q35 77 37 87 L38 102 L42 121 L40 137 L40 155 L36 160 Q35 164 41 164 L48 164 L49 157 L51 138 L52 124 L55 99Z',
            class: 'body-outline'
        }));
        for (const [id, d] of regions[side]) {
            const level = primary.includes(id) ? 'primary' : secondary.includes(id) ? 'secondary' : 'inactive';
            halves.append(element('path', { d, class: 'body-region ' + level, 'data-muscle-id': id }));
        }
        const mirrored = halves.cloneNode(true);
        mirrored.setAttribute('transform', 'translate(110 0) scale(-1 1)');
        svg.append(halves, mirrored);
        const label = document.createElement('span');
        label.textContent = side === 'front' ? 'Front' : 'Back';
        figure.append(svg, label);
        return figure;
    }

    function render(target, primary, secondary) {
        target.replaceChildren();
        if (!primary.length && !secondary.length) return;
        const layout = document.createElement('div');
        layout.className = 'muscle-views';
        layout.append(view('front', primary, secondary), view('back', primary, secondary));
        const legend = document.createElement('p');
        legend.className = 'muscle-legend';
        for (const [level, text] of [['primary', 'Primary'], ['secondary', 'Secondary']]) {
            const item = document.createElement('span');
            item.className = level;
            item.textContent = text;
            legend.append(item);
        }
        target.append(layout, legend);
    }

    return { render };
})();
