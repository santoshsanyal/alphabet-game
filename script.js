'use strict';

// ---------- Config ----------

// A pool of child-friendly vivid colors for the letter balloons
const COLORS = [
    { bg: '#fb7185', dark: '#e11d48', shadow: '#9f1239' },
    { bg: '#38bdf8', dark: '#2563eb', shadow: '#1e40af' },
    { bg: '#facc15', dark: '#eab308', shadow: '#854d0e' },
    { bg: '#f472b6', dark: '#db2777', shadow: '#9d174d' },
    { bg: '#c084fc', dark: '#9333ea', shadow: '#6b21a8' },
    { bg: '#fb923c', dark: '#ea580c', shadow: '#9a3412' },
    { bg: '#2dd4bf', dark: '#0d9488', shadow: '#0f766e' }
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

// Each age group gets its own difficulty and amount of help.
const PROFILES = {
    little: {
        label: 'Little ones',
        ages: '1–3',
        icon: '🧸',
        defaultMode: 'free',
        count: level => Math.min(2 + level, 5),
        distractors: () => 0,
        pageSize: 4,
        freeCount: 4,
        showTimer: false,
        showStreak: false,
        missStyle: 'gentle',
        idleHintMs: 4000,
        chatty: true,
        chunked: true
    },
    learner: {
        label: 'Learners',
        ages: '4–5',
        icon: '🐥',
        defaultMode: 'order',
        count: level => Math.min(3 + level, 8),
        distractors: level => (level >= 5 ? 1 : 0),
        pageSize: 6,
        freeCount: 6,
        showTimer: false,
        showStreak: true,
        missStyle: 'soft',
        idleHintMs: 8000,
        chatty: true,
        chunked: true
    },
    big: {
        label: 'Big kids',
        ages: '6–7',
        icon: '🦉',
        defaultMode: 'order',
        count: level => Math.min(4 + level, 10),
        distractors: level => Math.max(0, Math.min(level - 2, 4)),
        pageSize: 8,
        freeCount: 8,
        showTimer: true,
        showStreak: true,
        missStyle: 'buzz',
        idleHintMs: null,
        chatty: false,
        chunked: false
    }
};
const AGE_ORDER = ['little', 'learner', 'big'];

const MODES = {
    free: { label: 'Free Play', icon: '🎈', blurb: 'Pop any balloon', instructions: 'Pop any balloon to hear its letter and word.' },
    order: { label: 'A to Z', icon: 'AB', blurb: 'Letters in order', instructions: 'Pop the balloons in alphabet order.' },
    reverse: { label: 'Z to A', icon: 'ZY', blurb: 'Backwards order', instructions: 'Pop the balloons backwards, from Z towards A.' },
    lower: { label: 'abc', icon: 'ab', blurb: 'Small letters', instructions: 'Pop the small letters in alphabet order.' },
    match: { label: 'Big & Small', icon: 'Aa', blurb: 'Match the pairs', instructions: 'Find the small letter that matches the big one.' },
    full: { label: 'A–Z Challenge', icon: '🏆', blurb: 'All 26 letters', instructions: 'Pop all 26 letters from A to Z!' }
};
const MODE_ORDER = ['free', 'order', 'reverse', 'lower', 'match', 'full'];

// ---------- Saved settings (the game still works if storage is blocked) ----------

const store = {
    get(key, fallback) {
        try {
            const value = window.localStorage.getItem(`abp.${key}`);
            return value === null ? fallback : JSON.parse(value);
        } catch (error) {
            return fallback;
        }
    },
    set(key, value) {
        try {
            window.localStorage.setItem(`abp.${key}`, JSON.stringify(value));
        } catch (error) {
            // Private mode or blocked storage: keep playing without saving.
        }
    }
};

// ---------- State ----------

const state = {
    age: 'learner',
    mode: 'order',
    level: 1,
    sequence: [],
    distractors: [],
    colors: new Map(),
    pageIndex: 0,
    expectedIndex: 0,
    misses: 0,
    streak: 0,
    popped: 0,
    startedAt: null,
    finishedAt: null,
    playing: false,
    autoHints: 0,
    lastPopped: null
};

let soundEnabled = store.get('sound', true) !== false;
let audioContext = null;
let timerId = null;
let idleTimerId = null;
let roundTimeouts = [];
let speechVoice = null;

const savedAge = store.get('age', 'learner');
state.age = PROFILES[savedAge] ? savedAge : 'learner';
state.mode = savedModeFor(state.age);

// ---------- DOM ----------

const $ = id => document.getElementById(id);
const gameEl = $('game');
const container = $('letters-container');
const instructionsEl = $('instructions');
const statLevel = $('stat-level');
const statLeft = $('stat-left');
const statPopped = $('stat-popped');
const statStreak = $('stat-streak');
const statTime = $('stat-time');
const levelCount = $('level');
const lettersLeftCount = $('letters-left');
const poppedCount = $('popped-count');
const streakCount = $('streak');
const timerCount = $('timer');
const targetLabel = $('target-label');
const nextLetter = $('next-letter');
const wordCard = $('word-card');
const wordEmoji = $('word-emoji');
const wordText = $('word-text');
const progressTrack = $('progress-track');
const feedback = $('feedback');
const hintBtn = $('hint-btn');
const shuffleBtn = $('shuffle-btn');
const soundBtn = $('sound-btn');
const homeBtn = $('home-btn');
const startScreen = $('start-screen');
const agePicker = $('age-picker');
const modePicker = $('mode-picker');
const playBtn = $('play-btn');
const startSoundBtn = $('start-sound-btn');
const winOverlay = $('win-overlay');
const winStars = $('win-stars');
const winTitle = $('win-title');
const roundSummary = $('round-summary');
const bestNote = $('best-note');
const winRecap = $('win-recap');
const nextRoundBtn = $('next-round-btn');
const winHomeBtn = $('win-home-btn');
const playAgainBtn = $('play-again-btn');

// ---------- Small helpers ----------

const profile = () => PROFILES[state.age];
const modeInfo = () => MODES[state.mode];
const isFree = () => state.mode === 'free';

function savedModeFor(age) {
    const mode = store.get(`mode.${age}`, PROFILES[age].defaultMode);
    return MODES[mode] ? mode : PROFILES[age].defaultMode;
}

function levelKey() {
    return `level.${state.age}.${state.mode}`;
}

function hasLevels() {
    return state.mode !== 'free' && state.mode !== 'full';
}

// How a letter appears on a balloon in the current mode
function balloonText(letter) {
    return state.mode === 'lower' || state.mode === 'match' ? letter.toLowerCase() : letter;
}

// How a letter appears in the "Find" bubble (Big & Small shows the big letter)
function targetText(letter) {
    return state.mode === 'lower' ? letter.toLowerCase() : letter;
}

function wordFor(letter) {
    return LETTER_WORDS[letter] || { word: letter, emoji: '🎈' };
}

// Big & Small keeps the capital so the word card doesn't give away the small letter.
function shownWord(letter) {
    const { word } = wordFor(letter);
    return state.mode === 'lower' ? word.toLowerCase() : word;
}

// Speech engines often read a lone "A" inside a sentence as "uh".
function sayLetter(letter) {
    return letter === 'A' ? 'letter A' : letter;
}

function findPrompt(letter, verb = 'Find') {
    return `${verb}${state.mode === 'match' ? ' small' : ''} ${sayLetter(letter)}`;
}

function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function isOverlayOpen() {
    return !startScreen.hidden || !winOverlay.hidden;
}

function activeBalloons() {
    return Array.from(container.querySelectorAll('.letter-card:not(:disabled)'));
}

function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
}

function pick(items, count) {
    return shuffle([...items]).slice(0, count);
}

function restartAnimation(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
}

// setTimeout that is cancelled when the round ends or the player goes home
function later(fn, ms) {
    const id = setTimeout(() => {
        roundTimeouts = roundTimeouts.filter(timeout => timeout !== id);
        fn();
    }, ms);
    roundTimeouts.push(id);
    return id;
}

function clearRoundTimers() {
    roundTimeouts.forEach(clearTimeout);
    roundTimeouts = [];
    clearIdleHint();
    stopTimer();
}

// ---------- Overlays ----------

function syncOverlayState() {
    const open = isOverlayOpen();
    document.body.classList.toggle('overlay-open', open);
    gameEl.inert = open;
}

function showOverlay(element) {
    element.hidden = false;
    syncOverlayState();
}

function hideOverlay(element) {
    element.hidden = true;
    syncOverlayState();
}

// ---------- Start screen ----------

function buildStartScreen() {
    AGE_ORDER.forEach(age => {
        const info = PROFILES[age];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'age-btn';
        button.dataset.age = age;
        button.innerHTML = `<span class="age-icon" aria-hidden="true">${info.icon}</span>` +
            `<span class="age-label">${info.label}</span>` +
            `<span class="age-range">Ages ${info.ages}</span>`;
        button.addEventListener('click', () => {
            state.age = age;
            state.mode = savedModeFor(age);
            store.set('age', age);
            applyAge();
            updateStartScreen();
        });
        agePicker.appendChild(button);
    });

    MODE_ORDER.forEach(mode => {
        const info = MODES[mode];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'mode-btn';
        button.dataset.mode = mode;
        button.innerHTML = `<span class="mode-icon" aria-hidden="true">${info.icon}</span>` +
            `<span class="mode-label">${info.label}</span>` +
            `<span class="mode-blurb">${info.blurb}</span>` +
            '<span class="suggested-badge">Suggested</span>';
        button.addEventListener('click', () => {
            state.mode = mode;
            store.set(`mode.${state.age}`, mode);
            updateStartScreen();
        });
        modePicker.appendChild(button);
    });
}

function updateStartScreen() {
    agePicker.querySelectorAll('.age-btn').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.age === state.age));
    });
    modePicker.querySelectorAll('.mode-btn').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.mode === state.mode));
        button.classList.toggle('suggested', button.dataset.mode === profile().defaultMode);
    });

    const savedLevel = hasLevels() ? Number(store.get(levelKey(), 1)) || 1 : 1;
    playBtn.innerHTML = savedLevel > 1 ? `Play <small>Level ${savedLevel}</small>` : 'Play';
}

function applyAge() {
    document.body.dataset.age = state.age;
}

function startGame() {
    store.set('age', state.age);
    store.set(`mode.${state.age}`, state.mode);
    state.level = hasLevels() ? Math.max(1, Number(store.get(levelKey(), 1)) || 1) : 1;
    state.streak = 0;
    applyAge();
    hideOverlay(startScreen);
    startRound();
}

function goHome() {
    clearRoundTimers();
    state.playing = false;
    cancelSpeech();
    hideOverlay(winOverlay);
    updateStartScreen();
    showOverlay(startScreen);
    playBtn.focus();
}

// ---------- Building a round ----------

// Younger players walk through the alphabet in chunks: A–C, D–G, H–L, ...
function chunkStart(info, level) {
    let start = 0;
    for (let l = 1; l < level; l++) {
        start += info.count(l);
        if (start >= ALPHABET.length) start = 0;
    }
    return Math.min(start, ALPHABET.length - info.count(level));
}

function buildSequence() {
    const info = profile();
    if (state.mode === 'full') return [...ALPHABET];

    const count = info.count(state.level);
    if (state.mode === 'match') return pick(ALPHABET, count);

    const start = info.chunked
        ? chunkStart(info, state.level)
        : Math.floor(Math.random() * (ALPHABET.length - count + 1));

    if (state.mode === 'reverse') {
        const end = ALPHABET.length - start;
        return ALPHABET.slice(end - count, end).reverse();
    }
    return ALPHABET.slice(start, start + count);
}

function buildDistractors(sequence) {
    if (state.mode === 'full') return [];
    const count = profile().distractors(state.level);
    return pick(ALPHABET.filter(letter => !sequence.includes(letter)), count);
}

function assignColors(letters) {
    const palette = shuffle([...COLORS]);
    letters.forEach((letter, index) => state.colors.set(letter, palette[index % palette.length]));
}

function pageSize() {
    return state.mode === 'full' ? profile().pageSize : state.sequence.length;
}

function pageEnd() {
    return Math.min((state.pageIndex + 1) * pageSize(), state.sequence.length);
}

function renderPage() {
    const start = state.pageIndex * pageSize();
    const letters = state.sequence.slice(start, pageEnd()).concat(state.distractors);
    assignColors(letters);
    renderBalloons(shuffle(letters), { enter: true });
}

function renderFreeBoard() {
    const letters = pick(ALPHABET, profile().freeCount);
    assignColors(letters);
    renderBalloons(letters, { enter: true });
}

function renderBalloons(letters, { enter = false } = {}) {
    container.innerHTML = '';
    container.classList.toggle('lowercase', state.mode === 'lower' || state.mode === 'match');
    const animateIn = enter && !prefersReducedMotion();

    letters.forEach((letter, index) => {
        const button = document.createElement('button');
        const shown = balloonText(letter);
        const color = state.colors.get(letter) || COLORS[index % COLORS.length];

        button.type = 'button';
        button.className = 'letter-card';
        button.dataset.letter = letter;
        button.setAttribute('aria-label', `Letter ${shown}`);
        button.style.setProperty('--balloon-color', color.bg);
        button.style.setProperty('--balloon-dark', color.dark);
        button.style.setProperty('--shadow-color', color.shadow);
        button.style.setProperty('--float-delay', `${(Math.random() * -2.4).toFixed(2)}s`);
        button.style.setProperty('--string-tilt', `${Math.floor(Math.random() * 11) - 5}deg`);

        if (animateIn) {
            button.classList.add('enter');
            button.style.setProperty('--enter-delay', `${index * 60}ms`);
        }

        const letterText = document.createElement('span');
        letterText.className = 'letter-text';
        letterText.textContent = shown;
        button.appendChild(letterText);

        button.addEventListener('click', () => handleTap(button));
        container.appendChild(button);
    });

    if (animateIn) {
        later(() => {
            container.querySelectorAll('.letter-card.enter').forEach(button => button.classList.remove('enter'));
        }, letters.length * 60 + 650);
    }
}

function startRound() {
    clearRoundTimers();
    hideOverlay(winOverlay);

    Object.assign(state, {
        expectedIndex: 0,
        pageIndex: 0,
        misses: 0,
        popped: 0,
        startedAt: null,
        finishedAt: null,
        autoHints: 0,
        lastPopped: null,
        playing: true,
        colors: new Map()
    });

    instructionsEl.textContent = modeInfo().instructions;
    resetWordCard();
    updateTimer();

    if (isFree()) {
        state.sequence = [];
        state.distractors = [];
        renderFreeBoard();
        setFeedback('Tap a balloon!');
        speak(profile().chatty ? ['Pop a balloon!'] : []);
    } else {
        state.sequence = buildSequence();
        state.distractors = buildDistractors(state.sequence);
        renderPage();
        const first = state.sequence[0];
        setFeedback(state.mode === 'match'
            ? `Find the small letter for ${first}`
            : `Find ${targetText(first)} first`);
        speak(profile().chatty ? [findPrompt(first)] : []);
    }

    updateStats();
    renderProgress();
    scheduleIdleHint();
}

// ---------- Playing ----------

function handleTap(button) {
    if (button.disabled || isOverlayOpen() || !state.playing) return;

    const letter = button.dataset.letter;

    if (!state.startedAt) {
        state.startedAt = Date.now();
        if (profile().showTimer && !isFree()) startTimer();
    }

    if (isFree()) {
        popFree(button, letter);
        return;
    }

    const target = state.sequence[state.expectedIndex];
    if (letter === target) {
        correctPop(button, letter);
    } else {
        wrongTap(button, letter, target);
    }
}

function popBalloon(button) {
    playPopSound();
    button.disabled = true;
    button.classList.remove('hint', 'shake', 'wobble', 'enter');
    button.classList.add('popping');
    popBurst(button);
    later(() => button.classList.add('removed'), 340);
}

function popFree(button, letter) {
    floatPicture(button, letter);
    popBalloon(button);
    state.popped++;
    state.lastPopped = letter;
    setFeedback(`${letter} is for ${shownWord(letter)}!`);
    speak([letter, wordFor(letter).word]);
    updateStats();
    restartAnimation(nextLetter, 'bump');

    if (activeBalloons().length === 0) {
        later(() => {
            playWinSound();
            launchCelebration();
            setFeedback('Hooray! More balloons!');
        }, 380);
        later(renderFreeBoard, 1200);
    }
}

function correctPop(button, letter) {
    const info = profile();
    floatPicture(button, letter);
    popBalloon(button);
    state.expectedIndex++;
    state.streak++;
    state.autoHints = 0;

    setFeedback(`${balloonText(letter)} is for ${shownWord(letter)}!`);
    updateStats();
    renderProgress();
    restartAnimation(nextLetter, 'bump');

    const lines = info.chatty ? [letter, wordFor(letter).word] : [letter];
    const next = state.sequence[state.expectedIndex];

    if (!next) {
        state.playing = false;
        state.finishedAt = Date.now();
        clearIdleHint();
        stopTimer();
        updateTimer();
        if (info.chatty) lines.push('Hooray! You did it!');
        speak(lines);
        later(finishRound, 650);
        return;
    }

    if (info.chatty) lines.push(findPrompt(next, 'Now find'));
    speak(lines);

    if (state.expectedIndex >= pageEnd()) {
        state.pageIndex++;
        setFeedback(`${balloonText(letter)} is for ${shownWord(letter)}! More balloons coming…`);
        later(renderPage, 650);
    }

    scheduleIdleHint();
}

function wrongTap(button, letter, target) {
    const info = profile();
    state.misses++;

    if (info.missStyle === 'gentle') {
        restartAnimation(button, 'wobble');
        showHint({ quiet: true });
    } else {
        state.streak = 0;
        restartAnimation(button, 'shake');
        if (info.missStyle === 'soft') {
            playSoftMissSound();
        } else {
            playMissSound();
        }
    }

    const tapped = balloonText(letter);
    const wanted = state.mode === 'match' ? `small ${balloonText(target)}` : targetText(target);
    setFeedback(`That's ${tapped}. Find ${wanted}!`, true);
    speak(info.chatty ? [`That's ${sayLetter(letter)}`, findPrompt(target)] : [letter]);

    updateStats();
    scheduleIdleHint();
}

function finishRound() {
    const info = profile();
    const elapsed = elapsedMs();
    const seconds = Math.round(elapsed / 1000);
    const stars = info.missStyle === 'gentle' ? 3 : state.misses === 0 ? 3 : state.misses <= 2 ? 2 : 1;

    // Best time, per age group, mode and number of letters
    bestNote.hidden = true;
    bestNote.classList.remove('is-new');
    if (info.showTimer && elapsed > 0) {
        const key = `best.${state.age}.${state.mode}.${state.sequence.length}`;
        const best = store.get(key, null);
        if (best === null || elapsed < best) store.set(key, elapsed);
        if (best !== null && elapsed < best) {
            bestNote.textContent = '⭐ New best time!';
            bestNote.classList.add('is-new');
            bestNote.hidden = false;
        } else if (best !== null) {
            bestNote.textContent = `Best time: ${Math.round(best / 1000)}s`;
            bestNote.hidden = false;
        }
    }

    if (hasLevels()) store.set(levelKey(), state.level + 1);

    winStars.innerHTML = '';
    winStars.setAttribute('aria-label', `${stars} of 3 stars`);
    for (let i = 0; i < 3; i++) {
        const star = document.createElement('span');
        star.className = i < stars ? 'star' : 'star empty';
        star.style.setProperty('--i', i);
        star.textContent = '★';
        star.setAttribute('aria-hidden', 'true');
        winStars.appendChild(star);
    }

    winTitle.textContent = stars === 3 ? 'Star job!' : stars === 2 ? 'Great work!' : 'You did it!';
    roundSummary.textContent = summaryText(seconds);

    winRecap.innerHTML = '';
    state.sequence.forEach(letter => {
        const item = document.createElement('span');
        item.className = 'recap-item';
        const emoji = document.createElement('span');
        emoji.className = 'recap-emoji';
        emoji.setAttribute('aria-hidden', 'true');
        emoji.textContent = wordFor(letter).emoji;
        const text = document.createElement('span');
        text.className = 'recap-letter';
        // Big & Small shows each pair, e.g. "Aa"
        text.textContent = state.mode === 'match' ? letter + letter.toLowerCase() : targetText(letter);
        item.title = `${balloonText(letter)} is for ${shownWord(letter)}`;
        item.append(emoji, text);
        winRecap.appendChild(item);
    });

    nextRoundBtn.textContent = state.mode === 'full' ? 'Play again' : 'Next round';
    playAgainBtn.hidden = !hasLevels();

    // Ignore taps for a moment so a fast-tapping child doesn't skip the celebration.
    winOverlay.classList.add('arming');
    later(() => winOverlay.classList.remove('arming'), 900);
    showOverlay(winOverlay);
    nextRoundBtn.focus();
    playWinSound();
    launchCelebration();
    launchConfetti();
}

function summaryText(seconds) {
    const info = profile();
    const first = targetText(state.sequence[0]);
    const last = targetText(state.sequence[state.sequence.length - 1]);
    const time = info.showTimer ? ` in ${seconds}s` : '';

    if (state.mode === 'full') return `You popped the whole alphabet${time}!`;
    if (state.mode === 'match') return `Level ${state.level}: you matched ${state.sequence.length} letters${time}!`;
    return `Level ${state.level}: you popped ${first} to ${last}${time}!`;
}

// ---------- Board info ----------

function updateStats() {
    const info = profile();
    const free = isFree();

    statLevel.hidden = !hasLevels();
    statLeft.hidden = free;
    statPopped.hidden = !free;
    statStreak.hidden = free || !info.showStreak;
    statTime.hidden = free || !info.showTimer;
    hintBtn.hidden = free;

    levelCount.textContent = state.level;
    lettersLeftCount.textContent = state.sequence.length - state.expectedIndex;
    poppedCount.textContent = state.popped;
    streakCount.textContent = state.streak;

    // The word card always belongs to the letter in the bubble beside it.
    if (free) {
        const last = state.lastPopped;
        targetLabel.textContent = last ? 'You popped' : 'Pop any balloon!';
        nextLetter.textContent = last ? balloonText(last) : '🎈';
        if (last) {
            nextLetter.setAttribute('aria-label', `You popped ${balloonText(last)}`);
            showWordCard(last);
        } else {
            nextLetter.removeAttribute('aria-label');
            resetWordCard();
        }
        return;
    }

    const next = state.sequence[state.expectedIndex];
    targetLabel.textContent = state.mode === 'match' ? 'Find small' : 'Find';
    nextLetter.textContent = next ? targetText(next) : '✓';
    nextLetter.setAttribute('aria-label', next ? `Next letter ${targetText(next)}` : 'All done');
    if (next) {
        showWordCard(next);
    } else {
        resetWordCard();
    }
}

function renderProgress() {
    progressTrack.innerHTML = '';
    progressTrack.hidden = isFree();
    if (isFree()) return;

    const total = state.sequence.length;
    progressTrack.setAttribute('role', 'progressbar');
    progressTrack.setAttribute('aria-label', 'Letters popped');
    progressTrack.setAttribute('aria-valuemin', '0');
    progressTrack.setAttribute('aria-valuemax', String(total));
    progressTrack.setAttribute('aria-valuenow', String(state.expectedIndex));

    if (total > 12) {
        progressTrack.classList.add('bar');
        const fill = document.createElement('span');
        fill.className = 'progress-fill';
        fill.style.width = `${(state.expectedIndex / total) * 100}%`;
        const count = document.createElement('span');
        count.className = 'progress-count';
        count.textContent = `${state.expectedIndex} / ${total}`;
        progressTrack.append(fill, count);
        return;
    }

    progressTrack.classList.remove('bar');
    progressTrack.style.setProperty('--steps', total);
    state.sequence.forEach((letter, index) => {
        const dot = document.createElement('span');
        dot.className = 'progress-dot';
        if (index < state.expectedIndex) {
            dot.classList.add('complete');
            dot.textContent = targetText(letter);
        } else if (index === state.expectedIndex) {
            dot.classList.add('current');
        }
        progressTrack.appendChild(dot);
    });
}

function showWordCard(letter) {
    if (wordCard.dataset.letter === letter && !wordCard.classList.contains('is-empty')) return;
    wordCard.dataset.letter = letter;
    const word = shownWord(letter);
    wordEmoji.textContent = wordFor(letter).emoji;
    wordText.textContent = '';
    const first = document.createElement('span');
    first.className = 'word-first';
    first.textContent = word.charAt(0);
    wordText.append(first, word.slice(1));
    wordCard.classList.remove('is-empty');
    restartAnimation(wordCard, 'show');
}

function resetWordCard() {
    delete wordCard.dataset.letter;
    wordEmoji.textContent = '';
    wordText.textContent = '';
    wordCard.classList.add('is-empty');
    wordCard.classList.remove('show');
}

function setFeedback(message, isMiss = false) {
    feedback.textContent = message;
    feedback.classList.toggle('miss', isMiss);
}

// ---------- Hints and shuffle ----------

function clearIdleHint() {
    clearTimeout(idleTimerId);
    idleTimerId = null;
}

// Younger players get a glowing nudge when they pause for a while.
function scheduleIdleHint() {
    clearIdleHint();
    const delay = profile().idleHintMs;
    if (!delay || isFree() || !state.playing || state.autoHints >= 3) return;
    idleTimerId = setTimeout(() => {
        state.autoHints++;
        showHint({ auto: true });
    }, delay);
}

function showHint({ auto = false, quiet = false } = {}) {
    if (isFree() || !state.playing || (!quiet && isOverlayOpen())) return;

    const letter = state.sequence[state.expectedIndex];
    const target = activeBalloons().find(button => button.dataset.letter === letter);
    if (!target) return;

    restartAnimation(target, 'hint');
    later(() => target.classList.remove('hint'), 1900);

    if (!quiet) {
        playHintSound();
        setFeedback(`Look! ${balloonText(letter)} is glowing`);
        speak(profile().chatty ? [findPrompt(letter)] : [letter]);
    }

    if (!auto) state.autoHints = 0;
    scheduleIdleHint();
}

function shuffleVisibleLetters() {
    if (!state.playing || isOverlayOpen()) return;
    const letters = activeBalloons().map(button => button.dataset.letter);
    if (letters.length < 2) return;

    renderBalloons(shuffle(letters));
    setFeedback('Balloons shuffled!');
    playHintSound();
}

// ---------- Effects ----------

function popBurst(button) {
    const game = document.querySelector('.game-container');
    const gameBox = game.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const centerX = buttonBox.left + buttonBox.width / 2 - gameBox.left;
    const centerY = buttonBox.top + buttonBox.height / 2 - gameBox.top;
    const bitColor = button.style.getPropertyValue('--balloon-color') || '#22c55e';
    const bits = prefersReducedMotion() ? 6 : 12;

    for (let i = 0; i < bits; i++) {
        const bit = document.createElement('span');
        const angle = (Math.PI * 2 * i) / bits;
        const distance = 46 + Math.random() * 26;

        bit.className = 'pop-bit';
        bit.style.backgroundColor = bitColor;
        bit.style.left = `${centerX}px`;
        bit.style.top = `${centerY}px`;
        bit.style.setProperty('--x', `${Math.cos(angle) * distance}px`);
        bit.style.setProperty('--y', `${Math.sin(angle) * distance}px`);
        bit.style.setProperty('--rotate', `${Math.floor(Math.random() * 180)}deg`);
        game.appendChild(bit);
        bit.addEventListener('animationend', () => bit.remove(), { once: true });
    }
}

// The popped letter's picture floats up out of its balloon.
function floatPicture(button, letter) {
    if (prefersReducedMotion()) return;
    const gameBox = gameEl.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const picture = document.createElement('span');

    picture.className = 'pop-picture';
    picture.setAttribute('aria-hidden', 'true');
    picture.textContent = wordFor(letter).emoji;
    picture.style.left = `${buttonBox.left + buttonBox.width / 2 - gameBox.left}px`;
    picture.style.top = `${buttonBox.top + buttonBox.height / 2 - gameBox.top}px`;
    gameEl.appendChild(picture);
    picture.addEventListener('animationend', () => picture.remove(), { once: true });
}

function sparkle(button) {
    const game = document.querySelector('.game-container');
    const gameBox = game.getBoundingClientRect();
    const buttonBox = button.getBoundingClientRect();
    const centerX = buttonBox.left + buttonBox.width / 2 - gameBox.left;
    const centerY = buttonBox.top + buttonBox.height / 2 - gameBox.top;

    for (let i = 0; i < 6; i++) {
        const spark = document.createElement('span');
        spark.className = 'spark';
        spark.textContent = '★';
        spark.style.left = `${centerX}px`;
        spark.style.top = `${centerY}px`;
        spark.style.setProperty('--x', `${Math.cos(i) * 58}px`);
        spark.style.setProperty('--y', `${Math.sin(i) * 48}px`);
        game.appendChild(spark);
        spark.addEventListener('animationend', () => spark.remove(), { once: true });
    }
}

function launchCelebration() {
    if (prefersReducedMotion()) return;
    Array.from(container.querySelectorAll('.letter-card')).forEach((button, index) => {
        later(() => sparkle(button), index * 70);
    });
}

function launchConfetti() {
    if (prefersReducedMotion()) return;
    const layer = document.createElement('div');
    layer.className = 'confetti-layer';
    layer.setAttribute('aria-hidden', 'true');

    for (let i = 0; i < 60; i++) {
        const piece = document.createElement('span');
        const color = COLORS[i % COLORS.length];
        piece.className = 'confetti';
        piece.style.left = `${Math.random() * 100}%`;
        piece.style.backgroundColor = i % 2 ? color.bg : color.dark;
        piece.style.setProperty('--delay', `${(Math.random() * 0.6).toFixed(2)}s`);
        piece.style.setProperty('--duration', `${(1.8 + Math.random() * 1.2).toFixed(2)}s`);
        piece.style.setProperty('--drift', `${Math.round(Math.random() * 160 - 80)}px`);
        piece.style.setProperty('--spin', `${Math.round(Math.random() * 720 - 360)}deg`);
        layer.appendChild(piece);
    }

    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 3400);
}

// ---------- Timer ----------

function startTimer() {
    stopTimer();
    updateTimer();
    timerId = setInterval(updateTimer, 1000);
}

function stopTimer() {
    if (timerId) {
        clearInterval(timerId);
        timerId = null;
    }
}

function elapsedMs() {
    if (!state.startedAt) return 0;
    return (state.finishedAt || Date.now()) - state.startedAt;
}

function updateTimer() {
    timerCount.textContent = `${Math.floor(elapsedMs() / 1000)}s`;
}

// ---------- Sound ----------

function getAudioContext() {
    if (!soundEnabled) return null;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;

    if (!audioContext) {
        audioContext = new AudioContextClass();
    }

    if (audioContext.state === 'suspended') {
        audioContext.resume();
    }

    return audioContext;
}

function playTone(frequency, duration, type = 'sine', volume = 0.05, startDelay = 0) {
    const context = getAudioContext();
    if (!context) return;

    const startAt = context.currentTime + startDelay;
    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.03);
}

function playNoiseBurst(duration = 0.12, volume = 0.1) {
    const context = getAudioContext();
    if (!context) return;

    const frameCount = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, frameCount, context.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < frameCount; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    const now = context.currentTime;

    source.buffer = buffer;
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(650, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start(now);
    source.stop(now + duration);
}

function playPopSound() {
    playNoiseBurst(0.13, 0.11);
    playTone(620, 0.08, 'triangle', 0.04, 0.01);
    playTone(980, 0.08, 'sine', 0.035, 0.06);
}

function playMissSound() {
    playTone(220, 0.13, 'sawtooth', 0.035);
}

function playSoftMissSound() {
    playTone(392, 0.12, 'sine', 0.03);
    playTone(330, 0.16, 'sine', 0.025, 0.09);
}

function playHintSound() {
    playTone(660, 0.08, 'sine', 0.035);
    playTone(880, 0.09, 'sine', 0.03, 0.08);
}

function playWinSound() {
    [523, 659, 784, 1046].forEach((frequency, index) => {
        playTone(frequency, 0.12, 'triangle', 0.04, index * 0.09);
    });
}

// ---------- Speech ----------

const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function pickVoice() {
    const voices = window.speechSynthesis.getVoices();
    speechVoice = voices.find(voice => voice.lang === 'en-US' && voice.localService) ||
        voices.find(voice => /^en[-_]US/i.test(voice.lang)) ||
        voices.find(voice => /^en/i.test(voice.lang)) ||
        null;
}

if (canSpeak) {
    pickVoice();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
    } else {
        window.speechSynthesis.onvoiceschanged = pickVoice;
    }
}

function cancelSpeech() {
    if (canSpeak) window.speechSynthesis.cancel();
}

// Speak a few short lines one after another, replacing anything still being said.
function speak(lines) {
    if (!canSpeak) return;
    cancelSpeech();
    if (!soundEnabled) return;

    lines.filter(Boolean).forEach(text => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'en-US';
        if (speechVoice) utterance.voice = speechVoice;
        utterance.pitch = 1.15;
        utterance.rate = 0.8;
        window.speechSynthesis.speak(utterance);
    });
}

function setSound(enabled) {
    soundEnabled = enabled;
    store.set('sound', enabled);
    [soundBtn, startSoundBtn].forEach(button => {
        button.textContent = enabled ? '🔊 Sound on' : '🔇 Sound off';
        button.setAttribute('aria-pressed', String(enabled));
    });
    if (!enabled) cancelSpeech();
}

// ---------- Input ----------

document.addEventListener('keydown', event => {
    if (isOverlayOpen() || event.metaKey || event.ctrlKey || event.altKey) return;

    if (event.key === '?') {
        showHint();
        return;
    }

    const key = event.key.length === 1 ? event.key.toUpperCase() : '';
    if (!/^[A-Z]$/.test(key)) return;

    const target = activeBalloons().find(button => button.dataset.letter === key);
    if (target) {
        restartAnimation(target, 'keyboard-press');
        later(() => target.classList.remove('keyboard-press'), 140);
        handleTap(target);
    } else if (state.playing && !isFree() && profile().showTimer) {
        setFeedback(`No ${balloonText(key)} here`, true);
    }
});

hintBtn.addEventListener('click', () => showHint());
shuffleBtn.addEventListener('click', shuffleVisibleLetters);
homeBtn.addEventListener('click', goHome);
winHomeBtn.addEventListener('click', goHome);
soundBtn.addEventListener('click', () => setSound(!soundEnabled));
startSoundBtn.addEventListener('click', () => setSound(!soundEnabled));
playBtn.addEventListener('click', startGame);

nextRoundBtn.addEventListener('click', () => {
    if (hasLevels()) state.level++;
    startRound();
});

playAgainBtn.addEventListener('click', () => {
    state.level = 1;
    state.streak = 0;
    store.set(levelKey(), 1);
    startRound();
});

// ---------- Start ----------

applyAge();
setSound(soundEnabled);
buildStartScreen();
updateStartScreen();
showOverlay(startScreen);
