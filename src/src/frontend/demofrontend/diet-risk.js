const generateDietBtn = document.getElementById('generateDietBtn');
const saveDietBtn = document.getElementById('saveDietBtn');
const dietNotice = document.getElementById('dietNotice');
const dietQueryInput = document.getElementById('dietQueryInput');
const mealPlanList = document.getElementById('mealPlanList');
const nutritionSummary = document.getElementById('nutritionSummary');
const riskChart = document.getElementById('riskChart');
const riskLegend = document.getElementById('riskLegend');
const riskAssessment = document.getElementById('riskAssessment');
const tipsList = document.getElementById('tipsList');
const API_BASE = 'http://localhost:5000';

let lastQuery = '';
let latestContext = [];
let latestDietPlan = null;
let latestContextIds = [];
let latestRawPlan = null;

function setDietNotice(message, type = 'info') {
    if (!dietNotice) return;
    if (!message) {
        dietNotice.hidden = true;
        dietNotice.textContent = '';
        dietNotice.className = 'diet-notice';
        return;
    }
    dietNotice.hidden = false;
    dietNotice.textContent = message;
    dietNotice.className = `diet-notice ${type}`;
}

function formatNumber(value, suffix = '') {
    if (typeof value !== 'number' || Number.isNaN(value)) {
        return suffix ? `0${suffix}` : '0';
    }
    const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
    return suffix ? `${rounded}${suffix}` : `${rounded}`;
}

function renderMealPlan(dietPlan = {}, diagnosisSummary = '') {
    mealPlanList.innerHTML = '';

    if (diagnosisSummary) {
        const summary = document.createElement('div');
        summary.className = 'diagnosis-summary';
        summary.textContent = diagnosisSummary;
        mealPlanList.appendChild(summary);
    }

    const segments = [
        { label: 'Breakfast', value: dietPlan.breakfast },
        { label: 'Lunch', value: dietPlan.lunch },
        { label: 'Dinner', value: dietPlan.dinner },
    ];

    const grid = document.createElement('div');
    grid.className = 'meal-grid';
    let hasRecommendation = false;

    segments.forEach((segment) => {
        const column = document.createElement('div');
        column.className = 'meal-column';

        const heading = document.createElement('div');
        heading.className = 'meal-column-title';
        heading.textContent = segment.label;

        const body = document.createElement('div');
        body.className = 'meal-column-body';
        const text = segment.value && segment.value.trim() ? segment.value : 'No recommendation provided.';
        if (segment.value && segment.value.trim()) {
            hasRecommendation = true;
        }
        body.textContent = text;

        column.appendChild(heading);
        column.appendChild(body);
        grid.appendChild(column);
    });

    if (!hasRecommendation) {
        mealPlanList.innerHTML += '<p class="diet-placeholder">No meal recommendations provided.</p>';
        return;
    }

    mealPlanList.appendChild(grid);
}

function renderNutrition(nutrition = {}) {
    nutritionSummary.innerHTML = '';
    const title = document.createElement('h4');
    title.textContent = 'Nutritional Balance';
    nutritionSummary.appendChild(title);

    if (typeof nutrition === 'string') {
        const paragraph = document.createElement('p');
        paragraph.className = 'nutrition-notes';
        paragraph.textContent = nutrition || 'Nutrition summary will appear here.';
        nutritionSummary.appendChild(paragraph);
        return;
    }

    const stats = [
        { label: 'Calories', value: nutrition.calories, suffix: ' kcal' },
        { label: 'Carbs', value: nutrition.carbs, suffix: ' g' },
        { label: 'Fats', value: nutrition.fats, suffix: ' g' },
        { label: 'Protein', value: nutrition.protein, suffix: ' g' },
    ];

    const list = document.createElement('ul');
    list.className = 'nutrition-list';

    let hasStats = false;
    stats.forEach((stat) => {
        if (stat.value && !Number.isNaN(Number(stat.value)) && Number(stat.value) > 0) {
            hasStats = true;
        }
        const item = document.createElement('li');
        item.textContent = `${stat.label}: ${formatNumber(Number(stat.value) || 0, stat.suffix)}`;
        list.appendChild(item);
    });

    if (!hasStats) {
        list.innerHTML = '<li class="diet-placeholder">Nutrition details will appear here.</li>';
    }

    nutritionSummary.appendChild(list);

    if (nutrition.notes) {
        const notes = document.createElement('p');
        notes.className = 'nutrition-notes';
        notes.textContent = nutrition.notes;
        nutritionSummary.appendChild(notes);
    }
}

function renderRisk(riskSlices = [], assessment = '') {
    riskChart.innerHTML = '';
    riskLegend.innerHTML = '';
    riskAssessment.textContent = assessment || 'No risk insights provided.';

    const validSlices = Array.isArray(riskSlices) ? riskSlices.filter((slice) => slice && typeof slice === 'object') : [];
    const total = validSlices.reduce((sum, slice) => sum + (Number(slice.value) || 0), 0);
    if (!validSlices.length || total <= 0) {
        const empty = document.createElement('span');
        empty.className = 'risk-empty';
        empty.textContent = 'No data';
        riskChart.appendChild(empty);

        const placeholder = document.createElement('li');
        placeholder.className = 'diet-placeholder';
        placeholder.textContent = 'Risk breakdown will appear here.';
        riskLegend.appendChild(placeholder);
        return;
    }

    const palette = ['#f87171', '#60a5fa', '#34d399', '#facc15', '#a78bfa'];
    let currentPercent = 0;
    const gradientStops = [];

    validSlices.forEach((slice, index) => {
        const value = Number(slice.value) || 0;
        const pct = (value / total) * 100;
        const start = currentPercent;
        currentPercent += pct;
        const end = currentPercent;
        const color = palette[index % palette.length];
        gradientStops.push(`${color} ${start}% ${end}%`);

        const legendItem = document.createElement('li');
        const colorDot = document.createElement('span');
        colorDot.style.background = color;
        const label = document.createElement('p');
        label.textContent = `${slice.label || 'Risk'} • ${formatNumber(pct, '%')}`;

        legendItem.appendChild(colorDot);
        legendItem.appendChild(label);
        riskLegend.appendChild(legendItem);
    });

    const chart = document.createElement('div');
    chart.className = 'risk-circle';
    chart.style.background = `conic-gradient(${gradientStops.join(', ')})`;
    riskChart.appendChild(chart);
}

function renderTips(tips = []) {
    tipsList.innerHTML = '';
    if (!Array.isArray(tips) || !tips.length) {
        tipsList.innerHTML = '<p class="diet-placeholder">AI-guided lifestyle tips will be displayed here after generating a plan.</p>';
        return;
    }

    tips.forEach((tip) => {
        const card = document.createElement('div');
        card.className = 'tip-card';

        const title = document.createElement('h4');
        title.textContent = tip.title || 'Tip';

        const description = document.createElement('p');
        description.textContent = tip.description || '';

        card.appendChild(title);
        card.appendChild(description);
        tipsList.appendChild(card);
    });
}

function renderDietPlan(dietPlanResult = {}) {
    const structure = dietPlanResult.dietPlan || dietPlanResult;
    renderMealPlan(structure || {}, dietPlanResult.diagnosisSummary || structure?.diagnosisSummary || '');
    renderNutrition(structure?.nutrition || dietPlanResult.nutrition || {});
    renderRisk(dietPlanResult.riskSlices || [], dietPlanResult.riskAssessment || '');
    renderTips(dietPlanResult.healthTips || []);
    if (!mealPlanList || !nutritionSummary || !riskChart || !riskLegend || !riskAssessment || !tipsList) {
        console.warn('Diet Risk DOM not fully available.');
    }
    if (dietPlanResult.notice) {
        setDietNotice(dietPlanResult.notice, 'warning');
    }
}

function setDietButtonsLoading(isLoading) {
    if (generateDietBtn) {
        generateDietBtn.disabled = isLoading;
        generateDietBtn.classList.toggle('loading', isLoading);
    }
    if (saveDietBtn) {
        saveDietBtn.disabled = isLoading || !latestDietPlan;
        if (isLoading) {
            saveDietBtn.classList.add('loading');
        } else {
            saveDietBtn.classList.remove('loading');
        }
    }
}

function resetDietState() {
    latestDietPlan = null;
    latestContext = [];
    latestContextIds = [];
    latestRawPlan = null;
    if (saveDietBtn) {
        saveDietBtn.disabled = true;
    }
    renderDietPlan({});
}

async function generateDietPlan() {
    const dietDescription = dietQueryInput ? dietQueryInput.value.trim() : '';
    if (!dietDescription) {
        setDietNotice('Describe your health concern before generating a diet plan.', 'warning');
        return;
    }

    lastQuery = dietDescription;
    saveDietBtn.disabled = true;
    setDietNotice('Generating diet plan...', 'info');
    setDietButtonsLoading(true);
    try {
        const response = await fetch(`${API_BASE}/dietplan/generate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ query: dietDescription }),
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        if (!data?.success) {
            throw new Error(data?.error || 'Diet plan generation failed');
        }

        latestDietPlan = data.dietPlan ? { ...data.dietPlan, generatedAt: data.generatedAt } : null;
        latestContextIds = Array.isArray(data.contextIds) ? data.contextIds : [];
        latestRawPlan = data.raw || null;
        if (Array.isArray(data.context)) {
            latestContext = data.context;
        }
        renderDietPlan(latestDietPlan || {});
        saveDietBtn.disabled = false;
        setDietNotice('Diet plan generated successfully.', 'success');
    } catch (error) {
        console.error('Diet plan generation error:', error);
        setDietNotice('Failed to generate diet plan. Please try again.', 'error');
        resetDietState();
    } finally {
        setDietButtonsLoading(false);
    }
}

async function saveDietPlan() {
    if (!latestDietPlan || !lastQuery) {
        setDietNotice('Generate a diet plan before saving.', 'warning');
        return;
    }

    setDietButtonsLoading(true);
    try {
        const response = await fetch(`${API_BASE}/dietplan/save`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                query: lastQuery,
                dietPlan: latestDietPlan,
                contextIds: latestContextIds,
                raw: latestRawPlan,
            }),
        });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const data = await response.json();
        if (!data?.success) {
            throw new Error(data?.error || 'Failed to save diet plan');
        }

        setDietNotice('Diet plan saved successfully.', 'success');
        saveDietBtn.disabled = true;
    } catch (error) {
        console.error('Diet plan save error:', error);
        setDietNotice('Unable to save diet plan. Please try again later.', 'error');
    } finally {
        setDietButtonsLoading(false);
    }
}

if (generateDietBtn) {
    generateDietBtn.addEventListener('click', (event) => {
        event.preventDefault();
        generateDietPlan();
    });
}

if (saveDietBtn) {
    saveDietBtn.addEventListener('click', (event) => {
        event.preventDefault();
        saveDietPlan();
    });
}
