const CITIES = ['madrid', 'barcelona', 'sevilla', 'valencia'];
const CITY_NAMES = { madrid: 'Madrid', barcelona: 'Barcelona', sevilla: 'Sevilla', valencia: 'Valencia' };

// Umbrales de vulnerabilidad
const THRESHOLDS = {
    20: {
        madrid: { barrios: 0.92, secciones: 0.91 },
        barcelona: { barrios: 0.88, secciones: 0.91 },
        sevilla: { barrios: 0.90, secciones: 0.87 },
        valencia: { barrios: 0.699, secciones: 0.79 }
    },
    30: {
        madrid: { barrios: 0.73, secciones: 0.71 },
        barcelona: { barrios: 0.63, secciones: 0.67 },
        sevilla: { barrios: 0.71, secciones: 0.72 },
        valencia: { barrios: 0.578, secciones: 0.64 }
    }
};

// Archivos GeoJSON - usando GitHub raw URLs
// Tu repositorio de datos: andrei-turlea/urban-indicators-data en la rama master
const DATA_URL = 'https://raw.githubusercontent.com/andrei-turlea/urban-indicators-data/master';

const FILE_MAP = {
    madrid: {
        barrios: `${DATA_URL}/madrid_barrios_indicadores.geojson`,
        secciones: `${DATA_URL}/madrid_secciones_indicadores.geojson`
    },
    barcelona: {
        barrios: `${DATA_URL}/barcelona_barrios_indicadores.geojson`,
        secciones: `${DATA_URL}/barcelona_secciones_indicadores.geojson`
    },
    sevilla: {
        barrios: `${DATA_URL}/sevilla_barrios_indicadores.geojson`,
        secciones: `${DATA_URL}/sevilla_secciones_indicadores.geojson`
    },
    valencia: {
        barrios: `${DATA_URL}/valencia_barrios_indicadores.geojson`,
        secciones: `${DATA_URL}/valencia_secciones_indicadores.geojson`
    }
};

// Nombres legibles de variables
const VAR_NAMES = {
    pop_23: 'Población',
    porcentaje_fem: 'Mujeres',
    porcentaje_sin_estudio_postob: 'Sin estudios post-obligatorios',
    pob_renta_baja: 'Renta baja',
    pob_paro: 'Tasa de paro',
    pob_migrante: 'Población migrante',
    densidad_pob: 'Densidad',
    pct_alquiler: 'Viviendas en alquiler',
    lst_avg: 'Temperatura suelo',
    ndvi_new: 'Superficie verde',
    utci_22: 'Índice térmico UTCI',
    scores_vul_sociodemo: 'Vulnerabilidad sociodemográfica',
    scores_vul_residencial: 'Vulnerabilidad residencial',
    scores_vul_urbana: 'Vulnerabilidad urbana',
    viviendas_porcentaje_edades: 'Viviendas antiguas',
    edificios_mala_conservacion: 'Edificios mal estado',
    hog_uni_may: 'Hogares unipersonales mayores',
    pct_in_t10: 'Riesgo inundación T10',
    pct_in_t100: 'Riesgo inundación T100',
    pct_in_t500: 'Riesgo inundación T500'
};

// Variables de inundación que usan clasificación especial de 3 clases
const FLOOD_VARS = ['pct_in_t10', 'pct_in_t100', 'pct_in_t500'];

// Colores para clasificación especial de inundación
const FLOOD_COLORS = {
    0: '#e0e0e0',
    '0-1': '#fee090',
    '1+': '#d73027'
};

const COLORS = ['#313695', '#4575b4', '#74add1', '#abd9e9', '#e0f3f8', '#ffffbf', '#fee090', '#fdae61', '#f46d43', '#d73027', '#a50026'];
const REVERSED_COLORS = [...COLORS].reverse();

let data = {};
let currentLayer = 'vulnerabilidad';
let currentThreshold = 30;
let currentVariable = '';
let currentMethod = 'deciles';
let map;
let currentPopup = null;

function getAreaName(p, city) {
    if (city === 'valencia') return p.nbarrio || p.name || p.nom || 'Sin nombre';
    if (city === 'barcelona') return p.nom || p.name || p.cubarrio || 'Sin nombre';
    return p.name || p.nom || p.cubarrio || 'Sin nombre';
}

function getMunicipioName(p) {
    return p.nommuni || p.nmun || p.municipio || 'Desconocido';
}

function formatValue(value, key) {
    if (value === undefined || value === null) return 'N/A';
    if (typeof value !== 'number') return value;
    if (key === 'pop_23') return value.toLocaleString('es-ES');
    if (FLOOD_VARS.includes(key)) return value.toFixed(2) + '%';
    if (key.includes('porcentaje') || key.includes('pct_') || key === 'pob_renta_baja' || key === 'pob_paro' || 
        key === 'pob_migrante' || key === 'pct_alquiler' || key === 'viviendas_porcentaje_edades' || 
        key === 'edificios_mala_conservacion' || key === 'hog_uni_may' || key === 'ndvi_new' || key === 'porcentaje_fem') {
        return value.toFixed(1) + '%';
    }
    if (key === 'densidad_pob') return value.toFixed(1) + ' hab/Ha';
    if (key === 'lst_avg' || key === 'utci_22') return value.toFixed(1) + '°C';
    if (key.includes('scores_vul')) return value.toFixed(4);
    return value.toFixed(2);
}

function getFloodColor(value) {
    if (value === undefined || value === null || isNaN(value) || value === 0) return FLOOD_COLORS[0];
    if (value < 1) return FLOOD_COLORS['0-1'];
    return FLOOD_COLORS['1+'];
}

function getFloodCategory(value) {
    if (value === undefined || value === null || isNaN(value) || value === 0) return 'Sin riesgo (0%)';
    if (value < 1) return 'Riesgo bajo (<1%)';
    return 'Riesgo alto (≥1%)';
}

async function loadAllData() {
    document.getElementById('status').innerText = 'Cargando datos...';
    let loadedCount = 0;
    let totalFiles = CITIES.length * 2;
    
    for (const city of CITIES) {
        data[city] = {};
        for (const type of ['barrios', 'secciones']) {
            const url = FILE_MAP[city]?.[type];
            if (!url) continue;
            try {
                const resp = await fetch(url);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
                data[city][type] = await resp.json();
                loadedCount++;
                console.log(`Cargado ${city} ${type}: ${data[city][type].features.length}`);
                document.getElementById('status').innerText = `Cargando... ${Math.round(loadedCount/totalFiles*100)}%`;
            } catch(e) { 
                console.error(`Error ${city} ${type}:`, e);
                document.getElementById('status').innerText = `Error: ${city} ${type}`;
            }
        }
    }
    document.getElementById('status').innerText = 'Datos cargados';
    renderVulnerabilidad();
}

function isVulnerable(city, type, value) {
    const threshold = THRESHOLDS[currentThreshold]?.[city]?.[type];
    return threshold !== undefined && value !== null && value >= threshold;
}

function calculateBreaks(values, method) {
    if (values.length === 0) return null;
    values.sort((a, b) => a - b);
    if (method === 'deciles') {
        let breaks = [];
        for (let i = 1; i <= 9; i++) {
            let idx = Math.floor((i / 10) * (values.length - 1));
            breaks.push(values[idx]);
        }
        return { breaks, min: values[0], max: values[values.length-1] };
    } else {
        let minVal = values[0], maxVal = values[values.length-1];
        let interval = (maxVal - minVal) / 10;
        let breaks = [];
        for (let i = 1; i <= 9; i++) breaks.push(minVal + i * interval);
        return { breaks, min: minVal, max: maxVal };
    }
}

function getColor(value, breaksInfo, isReversed) {
    if (value === undefined || value === null || isNaN(value)) return '#cccccc';
    let colors = isReversed ? REVERSED_COLORS : COLORS;
    for (let i = 0; i < breaksInfo.breaks.length; i++) {
        if (value <= breaksInfo.breaks[i]) return colors[i];
    }
    return colors[colors.length - 1];
}

function moveLabelsToTop() {
    setTimeout(() => {
        if (!map.getStyle()) return;
        
        const layers = map.getStyle().layers;
        if (!layers) return;
        
        const labelLayers = [];
        
        for (let i = 0; i < layers.length; i++) {
            const layer = layers[i];
            if (!layer.id) continue;
            
            if (layer.type === 'symbol' || 
                layer.id.includes('label') || 
                layer.id.includes('_text') ||
                layer.id.includes('_name') ||
                layer.id.includes('toponym') ||
                layer.id.includes('place') ||
                layer.id.includes('municipality') ||
                layer.id.includes('locality') ||
                layer.id.includes('settlement') ||
                layer.id.includes('city') ||
                layer.id.includes('town') ||
                layer.id.includes('village') ||
                layer.id.includes('text') ||
                layer.id.includes('annotation')) {
                labelLayers.push(layer.id);
            }
        }
        
        labelLayers.forEach(labelId => {
            try {
                if (map.getLayer(labelId)) {
                    map.moveLayer(labelId);
                }
            } catch(e) {}
        });
        
        if (labelLayers.length > 0) {
            console.log(`Movidas ${labelLayers.length} capas de etiquetas a la parte superior`);
        }
    }, 200);
}

function renderThematic() {
    if (!currentVariable) return;
    removeLayers();
    
    const isFloodVar = FLOOD_VARS.includes(currentVariable);
    
    if (isFloodVar) {
        for (const city of CITIES) {
            let layerData = data[city]?.[currentLayer];
            if (!layerData?.features) continue;
            
            let features = layerData.features.map(f => {
                let val = f.properties?.[currentVariable];
                let color = getFloodColor(val);
                let category = getFloodCategory(val);
                return { ...f, properties: { ...f.properties, __color: color, __value: val, __category: category } };
            });
            
            let sourceId = `${city}-${currentLayer}`;
            addSource(sourceId, { type: 'FeatureCollection', features });
            addLayer(`${sourceId}-fill`, 'fill', sourceId, { 'fill-color': ['get', '__color'], 'fill-opacity': 0.75, 'fill-outline-color': '#888' });
            addLayer(`${sourceId}-line`, 'line', sourceId, { 'line-color': '#666', 'line-width': 0.5 });
            
            if (currentLayer === 'barrios') {
                addPopupToLayer(`${sourceId}-fill`, (f) => barrioFloodPopup(f, city));
            } else {
                addPopupToLayer(`${sourceId}-fill`, (f) => seccionFloodPopup(f, city));
            }
        }
        
        let varName = VAR_NAMES[currentVariable] || currentVariable;
        document.getElementById('legend').innerHTML = `
            <div class="legend-item"><strong>${varName}</strong></div>
            <div class="legend-item"><div class="legend-color" style="background:${FLOOD_COLORS[0]}; border:1px solid #ccc;"></div><span>Sin riesgo (0%)</span></div>
            <div class="legend-item"><div class="legend-color" style="background:${FLOOD_COLORS['0-1']};"></div><span>Riesgo bajo (&lt;1%)</span></div>
            <div class="legend-item"><div class="legend-color" style="background:${FLOOD_COLORS['1+']};"></div><span>Riesgo alto (≥1%)</span></div>
            <div class="legend-item" style="margin-top:5px;"><span style="font-size:9px;">Porcentaje de población en riesgo</span></div>
        `;
    } else {
        let isReversed = currentVariable === 'ndvi_new';
        let colors = isReversed ? REVERSED_COLORS : COLORS;
        
        let breaksByCity = {};
        for (const city of CITIES) {
            let layerData = data[city]?.[currentLayer];
            if (layerData?.features) {
                let values = layerData.features.map(f => f.properties?.[currentVariable]).filter(v => v !== undefined && v !== null && !isNaN(v));
                breaksByCity[city] = calculateBreaks(values, currentMethod);
            }
        }
        
        for (const city of CITIES) {
            let layerData = data[city]?.[currentLayer];
            if (!layerData?.features) continue;
            
            let breaksInfo = breaksByCity[city];
            let features = layerData.features.map(f => {
                let val = f.properties?.[currentVariable];
                let color = getColor(val, breaksInfo, isReversed);
                return { ...f, properties: { ...f.properties, __color: color, __value: val } };
            });
            
            let sourceId = `${city}-${currentLayer}`;
            addSource(sourceId, { type: 'FeatureCollection', features });
            addLayer(`${sourceId}-fill`, 'fill', sourceId, { 'fill-color': ['get', '__color'], 'fill-opacity': 0.7, 'fill-outline-color': '#888' });
            addLayer(`${sourceId}-line`, 'line', sourceId, { 'line-color': '#666', 'line-width': 0.5 });
            
            if (currentLayer === 'barrios') {
                addPopupToLayer(`${sourceId}-fill`, (f) => barrioFullPopup(f, city));
            } else {
                addPopupToLayer(`${sourceId}-fill`, (f) => seccionFullPopup(f, city));
            }
        }
        
        let firstCity = CITIES.find(c => breaksByCity[c]);
        if (firstCity && breaksByCity[firstCity]) {
            let b = breaksByCity[firstCity];
            let varName = VAR_NAMES[currentVariable] || currentVariable;
            let methodName = currentMethod === 'deciles' ? 'Deciles' : 'Intervalos iguales';
            document.getElementById('legend').innerHTML = `
                <div class="legend-item"><strong>${varName} (${methodName})</strong></div>
                <div class="legend-gradient" style="background: linear-gradient(to right, ${colors.join(', ')})"></div>
                <div class="legend-labels"><span>${b.min.toFixed(2)}</span><span>→</span><span>${b.max.toFixed(2)}</span></div>
                <div class="legend-item" style="margin-top:5px;"><span style="font-size:9px;">${isReversed ? 'Verde alto = mejor' : 'Rojo alto = mayor valor'}</span></div>
            `;
        }
    }
    
    moveLabelsToTop();
}

function barrioFloodPopup(f, city) {
    const p = f.properties;
    let html = `<h4>${getAreaName(p, city)}</h4>`;
    html += `<p><strong>Municipio:</strong> ${getMunicipioName(p)}</p>`;
    html += `<p class="popup-row" style="background:#f0f2f5; padding:4px; border-radius:4px;"><strong>${VAR_NAMES[currentVariable] || currentVariable}:</strong> ${formatValue(p[currentVariable], currentVariable)}</p>`;
    html += `<p class="popup-row"><strong>Categoría de riesgo:</strong> ${p.__category || getFloodCategory(p[currentVariable])}</p>`;
    
    html += `<h5>Otros riesgos de inundación</h5>`;
    if (p.pct_in_t10 !== undefined) html += `<div class="popup-row"><strong>Riesgo T10:</strong> ${formatValue(p.pct_in_t10, 'pct_in_t10')}</div>`;
    if (p.pct_in_t100 !== undefined) html += `<div class="popup-row"><strong>Riesgo T100:</strong> ${formatValue(p.pct_in_t100, 'pct_in_t100')}</div>`;
    if (p.pct_in_t500 !== undefined) html += `<div class="popup-row"><strong>Riesgo T500:</strong> ${formatValue(p.pct_in_t500, 'pct_in_t500')}</div>`;
    
    return html;
}

function seccionFloodPopup(f, city) {
    const p = f.properties;
    let html = `<h4>Sección: ${p.cusec || p.csec || '?'}</h4>`;
    html += `<p><strong>Municipio:</strong> ${getMunicipioName(p)}</p>`;
    html += `<p class="popup-row" style="background:#f0f2f5; padding:4px; border-radius:4px;"><strong>${VAR_NAMES[currentVariable] || currentVariable}:</strong> ${formatValue(p[currentVariable], currentVariable)}</p>`;
    html += `<p class="popup-row"><strong>Categoría de riesgo:</strong> ${p.__category || getFloodCategory(p[currentVariable])}</p>`;
    
    html += `<h5>Otros riesgos de inundación</h5>`;
    if (p.pct_in_t10 !== undefined) html += `<div class="popup-row"><strong>Riesgo T10:</strong> ${formatValue(p.pct_in_t10, 'pct_in_t10')}</div>`;
    if (p.pct_in_t100 !== undefined) html += `<div class="popup-row"><strong>Riesgo T100:</strong> ${formatValue(p.pct_in_t100, 'pct_in_t100')}</div>`;
    if (p.pct_in_t500 !== undefined) html += `<div class="popup-row"><strong>Riesgo T500:</strong> ${formatValue(p.pct_in_t500, 'pct_in_t500')}</div>`;
    
    return html;
}

function barrioFullPopup(f, city) {
    const p = f.properties;
    let html = `<h4>${getAreaName(p, city)}</h4>`;
    html += `<p><strong>Municipio:</strong> ${getMunicipioName(p)}</p>`;
    
    if (currentVariable && p[currentVariable] !== undefined) {
        html += `<p class="popup-row" style="background:#f0f2f5; padding:4px; border-radius:4px;"><strong>${VAR_NAMES[currentVariable] || currentVariable}:</strong> ${formatValue(p[currentVariable], currentVariable)}</p>`;
    }
    
    const categories = {
        'Población y Demografía': ['pop_23', 'porcentaje_fem', 'densidad_pob'],
        'Educación y Renta': ['porcentaje_sin_estudio_postob', 'pob_renta_baja', 'pob_sin_renta_alta'],
        'Empleo y Migración': ['pob_paro', 'pob_migrante'],
        'Vivienda': ['pct_alquiler', 'viviendas_porcentaje_edades', 'edificios_mala_conservacion', 'hog_uni_may'],
        'Ambiente': ['lst_avg', 'ndvi_new', 'utci_22'],
        'Riesgos Inundación': ['pct_in_t10', 'pct_in_t100', 'pct_in_t500'],
        'Vulnerabilidad': ['scores_vul_sociodemo', 'scores_vul_residencial', 'scores_vul_urbana']
    };
    
    for (const [cat, keys] of Object.entries(categories)) {
        let hasAny = false;
        let catHtml = '';
        for (const key of keys) {
            if (p[key] !== undefined && p[key] !== null) {
                hasAny = true;
                catHtml += `<div class="popup-row"><strong>${VAR_NAMES[key] || key}:</strong> ${formatValue(p[key], key)}</div>`;
            }
        }
        if (hasAny) {
            html += `<h5>${cat}</h5>${catHtml}`;
        }
    }
    return html;
}

function seccionFullPopup(f, city) {
    const p = f.properties;
    let html = `<h4>Sección: ${p.cusec || p.csec || '?'}</h4>`;
    html += `<p><strong>Municipio:</strong> ${getMunicipioName(p)}</p>`;
    
    if (currentVariable && p[currentVariable] !== undefined) {
        html += `<p class="popup-row" style="background:#f0f2f5; padding:4px; border-radius:4px;"><strong>${VAR_NAMES[currentVariable] || currentVariable}:</strong> ${formatValue(p[currentVariable], currentVariable)}</p>`;
    }
    
    const categories = {
        'Población': ['pop_23', 'porcentaje_fem', 'densidad_pob'],
        'Educación y Renta': ['porcentaje_sin_estudio_postob', 'pob_renta_baja'],
        'Empleo y Migración': ['pob_paro', 'pob_migrante'],
        'Vivienda': ['pct_alquiler', 'viviendas_porcentaje_edades', 'edificios_mala_conservacion'],
        'Ambiente': ['lst_avg', 'ndvi_new', 'utci_22'],
        'Riesgos Inundación': ['pct_in_t10', 'pct_in_t100', 'pct_in_t500'],
        'Vulnerabilidad': ['scores_vul_sociodemo', 'scores_vul_residencial', 'scores_vul_urbana']
    };
    
    for (const [cat, keys] of Object.entries(categories)) {
        let hasAny = false;
        let catHtml = '';
        for (const key of keys) {
            if (p[key] !== undefined && p[key] !== null) {
                hasAny = true;
                catHtml += `<div class="popup-row"><strong>${VAR_NAMES[key] || key}:</strong> ${formatValue(p[key], key)}</div>`;
            }
        }
        if (hasAny) {
            html += `<h5>${cat}</h5>${catHtml}`;
        }
    }
    return html;
}

function renderVulnerabilidad() {
    removeLayers();
    
    document.getElementById('legend').innerHTML = `
        <div class="legend-item"><div class="legend-color" style="background:#8b0000;"></div><span>Secciones vulnerables</span></div>
        <div class="legend-item"><div class="legend-color" style="background:#e0e0e0;"></div><span>Secciones no vulnerables</span></div>
        <div class="legend-item"><div class="legend-line" style="background:#1a3a5c; height:3px; width:20px;"></div><span>Barrios vulnerables</span></div>
        <div class="legend-item"><div class="legend-line" style="background:#aaa; height:1px; width:20px;"></div><span>Barrios no vulnerables</span></div>
    `;

    for (const city of CITIES) {
        const secciones = data[city]?.secciones;
        if (secciones?.features) {
            const features = secciones.features.map(f => {
                const val = f.properties?.scores_vul_urbana;
                const vul = isVulnerable(city, 'secciones', val);
                return { ...f, properties: { ...f.properties, __color: vul ? '#8b0000' : '#e0e0e0' } };
            });
            addSource(`${city}-secciones`, { type: 'FeatureCollection', features });
            addLayer(`${city}-secciones-fill`, 'fill', `${city}-secciones`, { 'fill-color': ['get', '__color'], 'fill-opacity': 0.7 });
            addLayer(`${city}-secciones-line`, 'line', `${city}-secciones`, { 'line-color': '#ccc', 'line-width': 0.3, 'line-opacity': 0.5 });
        }
        
        const barrios = data[city]?.barrios;
        if (barrios?.features) {
            const features = barrios.features.map(f => {
                const val = f.properties?.scores_vul_urbana;
                const vul = isVulnerable(city, 'barrios', val);
                return { ...f, properties: { ...f.properties, __vul: vul, __name: getAreaName(f.properties, city), __muni: getMunicipioName(f.properties) } };
            });
            addSource(`${city}-barrios`, { type: 'FeatureCollection', features });
            
            addLayer(`${city}-barrios-vul`, 'line', `${city}-barrios`, 
                { 'line-color': '#1a3a5c', 'line-width': 3, 'line-opacity': 0.95 }, 
                ['==', ['get', '__vul'], true]);
            
            addLayer(`${city}-barrios-normal`, 'line', `${city}-barrios`, 
                { 'line-color': '#888', 'line-width': 1, 'line-opacity': 0.7 }, 
                ['==', ['get', '__vul'], false]);
            
            addLayer(`${city}-barrios-click`, 'fill', `${city}-barrios`, 
                { 'fill-color': 'transparent', 'fill-opacity': 0 }, 
                null);
            
            addPopupToLayer(`${city}-barrios-click`, (f) => {
                const p = f.properties;
                return `<h4>${p.__name}</h4><p><strong>Municipio:</strong> ${p.__muni}</p>`;
            });
        }
    }
    
    moveLabelsToTop();
}

function removeLayers() {
    if (!map.getStyle()) return;
    const layers = map.getStyle().layers;
    if (layers) {
        const toRemove = [];
        for (let i = 0; i < layers.length; i++) {
            const layer = layers[i];
            if (layer.id && (layer.id.includes('-fill') || layer.id.includes('-line') || 
                layer.id.includes('-vul') || layer.id.includes('-normal') || layer.id.includes('-click'))) {
                toRemove.push(layer.id);
            }
        }
        toRemove.forEach(id => { if (map.getLayer(id)) map.removeLayer(id); });
    }
    
    CITIES.forEach(city => {
        if (map.getSource(`${city}-secciones`)) map.removeSource(`${city}-secciones`);
        if (map.getSource(`${city}-barrios`)) map.removeSource(`${city}-barrios`);
        if (map.getSource(`${city}-${currentLayer}`) && currentLayer !== 'vulnerabilidad') map.removeSource(`${city}-${currentLayer}`);
    });
    
    if (currentPopup) { currentPopup.remove(); currentPopup = null; }
}

function addSource(id, geojson) {
    if (map.getSource(id)) map.removeSource(id);
    map.addSource(id, { type: 'geojson', data: geojson });
}

function addLayer(id, type, source, paint, filter = null) {
    if (map.getLayer(id)) map.removeLayer(id);
    let layer = { id, type, source, paint };
    if (filter) layer.filter = filter;
    map.addLayer(layer);
}

function addPopupToLayer(layerId, getContent) {
    if (!map.getLayer(layerId)) return;
    
    map.on('click', layerId, (e) => {
        if (currentPopup) currentPopup.remove();
        if (e.features && e.features.length > 0) {
            const feature = e.features[0];
            currentPopup = new maplibregl.Popup({ closeOnClick: false, maxWidth: '400px' })
                .setLngLat(e.lngLat)
                .setHTML(getContent(feature))
                .addTo(map);
        }
    });
    
    map.on('mouseenter', layerId, () => map.getCanvas().style.cursor = 'pointer');
    map.on('mouseleave', layerId, () => map.getCanvas().style.cursor = '');
}

function setupUI() {
    document.querySelectorAll('[data-layer]').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('[data-layer]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentLayer = btn.dataset.layer;
            document.getElementById('vul-controls').style.display = currentLayer === 'vulnerabilidad' ? 'block' : 'none';
            document.getElementById('thematic-controls').style.display = currentLayer === 'vulnerabilidad' ? 'none' : 'block';
            if (currentLayer === 'vulnerabilidad') {
                renderVulnerabilidad();
            } else if (currentVariable) {
                renderThematic();
            } else {
                removeLayers();
                document.getElementById('legend').innerHTML = '<div class="legend-item">Seleccione una variable</div>';
            }
        };
    });
    
    document.querySelectorAll('[data-threshold]').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('[data-threshold]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentThreshold = parseInt(btn.dataset.threshold);
            if (currentLayer === 'vulnerabilidad') renderVulnerabilidad();
        };
    });
    
    document.getElementById('variable-select').onchange = (e) => {
        currentVariable = e.target.value;
        if (currentVariable && currentLayer !== 'vulnerabilidad') {
            renderThematic();
        }
    };
    
    document.querySelectorAll('[data-method]').forEach(btn => {
        btn.onclick = () => {
            document.querySelectorAll('[data-method]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentMethod = btn.dataset.method;
            if (currentVariable && currentLayer !== 'vulnerabilidad') renderThematic();
        };
    });
}

map = new maplibregl.Map({
    container: 'map',
    style: 'https://geoserveis.icgc.cat/contextmaps/icgc_mapa_base.json',
    center: [-3.5, 40.0],
    zoom: 6.5,
    minZoom: 6
});

map.on('load', () => {
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    setupUI();
    loadAllData();
    
    map.on('styledata', () => {
        setTimeout(() => moveLabelsToTop(), 100);
    });
    
    map.on('render', () => {
        if (!window._labelsMoved) {
            moveLabelsToTop();
            window._labelsMoved = true;
        }
    });
    
    setTimeout(() => moveLabelsToTop(), 500);
    setTimeout(() => moveLabelsToTop(), 1500);
    setTimeout(() => moveLabelsToTop(), 3000);
});

map.on('click', () => {
    setTimeout(() => moveLabelsToTop(), 50);
});

map.on('zoomend', () => {
    setTimeout(() => moveLabelsToTop(), 100);
});

map.on('error', (e) => {
    if (e.error?.status === 404) {
        map.setStyle('https://tiles.stadiamaps.com/styles/alidade_smooth.json');
    }
});