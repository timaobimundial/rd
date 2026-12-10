const sbur = [-47.966111, -19.764722];
const declinacaoSBUR = -22;

const resultadoTable = document.getElementById('resultado-table');
const resultadoTableBody = document.getElementById('resultado-table-body');
const resultadoContainer = document.getElementById('resultado-container');
const mensagemCarregamento = document.getElementById('mensagem-carregamento');
const imagemCarregamento = mensagemCarregamento.querySelector('img');

// Lista de provedores para rotação/fallback (ADSB.lol, Airplanes.live e ADSB.fi via Vercel)
const API_PROVIDERS = [
    "https://project-i7r19.vercel.app/api/bc",
    "https://project-i7r19.vercel.app/api/airplanes",
    "https://project-i7r19.vercel.app/api/adsbfi"
];

// polígono SBUR
const polygonCoordinates = [
    [-48.596667, -20.576667],
    [-48.028056, -20.553611],
    [-47.856111, -20.543611],
    [-47.382500, -20.583611],
    [-46.985556, -20.209722],
    [-46.943611, -19.674167],
    [-46.964722, -19.561111],
    [-47.148889, -19.155556],
    [-48.092778, -19.312778],
    [-48.524167, -19.376111],
    [-48.906111, -19.425000],
    [-48.891944, -19.980278],
    [-48.596667, -20.576667]
];

// polígono TMA Uberlândia
const polygonUberlandiaCoordinates = [
    [-48.524167, -19.376111],
    [-48.092778, -19.312778],
    [-47.148889, -19.155556],
    [-47.697222, -18.431667],
    [-47.890278, -18.286389],
    [-48.127778, -18.213333],
    [-48.152778, -18.210556],
    [-48.248056, -18.207778],
    [-48.341944, -18.219722],
    [-48.461389, -18.247778],
    [-48.848889, -18.576667],
    [-48.919722, -18.954167],
    [-48.906111, -19.425000],
    [-48.524167, -19.376111]
];

// polígono TMA Academia
const polygonAcademiaCoordinates = [
    [-47.726667, -23.067222],
    [-48.861111, -22.726111],
    [-48.710556, -22.587500],
    [-48.683333, -22.550833],
    [-48.641944, -22.480000],
    [-48.548611, -22.211389],
    [-48.658611, -22.083056],
    [-48.900000, -21.989444],
    [-49.733611, -21.663611],
    [-49.093889, -21.061389],
    [-48.935278, -20.910000],
    [-48.596667, -20.582222],
    [-48.028056, -20.553611],
    [-47.856111, -20.543611],
    [-47.382500, -20.950278],
    [-47.026944, -21.321667],
    [-46.975278, -21.521667],
    [-46.907222, -21.891389],
    [-46.775278, -22.375833],
    [-46.754722, -22.506389],
    [-46.755000, -22.686667],
    [-46.985278, -22.961389],
    [-47.440833, -23.146667],
    [-47.701667, -23.204722],
    [-47.812500, -23.276389],
    [-47.726667, -23.067222]
];

const polygon = turf.polygon([polygonCoordinates]);
const polygonUberlandia = turf.polygon([polygonUberlandiaCoordinates]);
const polygonAcademia = turf.polygon([polygonAcademiaCoordinates]);

window.aircraftMap = null;
window.aeronavesExibidas = [];
window.linhasSBUR = [];
window.linhasRumo = [];
window.estimadosMarkers = []; // Armazena marcadores dos estimados
window.aeronaveClicada = null;

function atualizarTitleRelativo(aircraftAlvo, planeMarker) {
    const el = planeMarker.getElement();
    const img = el ? el.querySelector('img') : null;
    if (!img) return;

    const origem = window.aeronaveClicada;

    if (!origem || origem.identifier === aircraftAlvo.identifier) {
        img.removeAttribute('title');
        return;
    }

    const pontoOrigem = turf.point([origem.longitude, origem.latitude]);
    const pontoAlvo = turf.point([aircraftAlvo.longitude, aircraftAlvo.latitude]);

    const distNM = Math.round(
        turf.distance(pontoOrigem, pontoAlvo, { units: 'kilometers' }) * 0.539957
    );

    const proaMag = parseInt(origem.rumoMagnetic);
    if (isNaN(proaMag)) {
        img.title = `${distNM}NM`;
        return;
    }

    const bearingTrue = turf.bearing(pontoOrigem, pontoAlvo);
    const dirMag = (bearingTrue - declinacaoSBUR + 360) % 360;
    const anguloRelativo = Math.round((dirMag - proaMag + 360) % 360)
        .toString()
        .padStart(3, '0');

    img.title = `${anguloRelativo}° ${distNM}NM`;
}

// Limpa marcadores de estimado da tela
function limparEstimadosAtuais() {
    if (window.estimadosMarkers && window.aircraftMap) {
        window.estimadosMarkers.forEach(m => window.aircraftMap.removeLayer(m));
    }
    window.estimadosMarkers = [];
}

// Limpa de forma absoluta todas as camadas do Leaflet e reseta os arrays de memória
function limparMapaCompleto() {
    limparEstimadosAtuais();
    window.aeronaveClicada = null;

    if (window.aircraftMap) {
        if (window.linhasSBUR) {
            window.linhasSBUR.forEach(linha => window.aircraftMap.removeLayer(linha));
        }
        if (window.linhasRumo) {
            window.linhasRumo.forEach(linha => window.aircraftMap.removeLayer(linha));
        }
        if (window.aeronavesExibidas) {
            window.aeronavesExibidas.forEach(ac => {
                if (ac.marker) window.aircraftMap.removeLayer(ac.marker);
                if (ac.inputMarker) window.aircraftMap.removeLayer(ac.inputMarker);
            });
        }
    }
    window.aeronavesExibidas = [];
    window.linhasSBUR = [];
    window.linhasRumo = [];
}

function abrirMapaAeronave(aircraft) {
    if (!window.aeronavesExibidas) window.aeronavesExibidas = [];
    if (!window.linhasSBUR) window.linhasSBUR = [];
    if (!window.linhasRumo) window.linhasRumo = [];
    
    // Evita duplicar a mesma aeronave caso o usuário clique duas vezes seguidas no mesmo ícone
    const jaExiste = window.aeronavesExibidas.some(ac => ac.identifier === aircraft.identifier);
    if (!jaExiste) {
        window.aeronavesExibidas.push(aircraft);
    }

    const mapDiv = document.getElementById('map');
    const metarContainer = document.querySelector('.container_metar');

    if (metarContainer) {
        const rect = metarContainer.getBoundingClientRect();
        mapDiv.style.display = 'block';
        mapDiv.style.position = 'fixed';
        mapDiv.style.top = rect.top + 'px';
        mapDiv.style.left = rect.left + 'px';
        mapDiv.style.width = rect.width + 'px';
        mapDiv.style.height = rect.height + 'px';
        mapDiv.style.margin = '0';
        mapDiv.style.padding = '0';
        mapDiv.style.zIndex = '9999';
    }

    if (!window.aircraftMap) {
        window.aircraftMap = L.map('map', {
            scrollWheelZoom: true
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap contributors'
        }).addTo(window.aircraftMap);

        const polygonLatLng = polygonCoordinates.map(c => [c[1], c[0]]);
        const polygonUberlandiaLatLng = polygonUberlandiaCoordinates.map(c => [c[1], c[0]]);
        const polygonAcademiaLatLng = polygonAcademiaCoordinates.map(c => [c[1], c[0]]);

        L.polygon(polygonLatLng, {
            color: 'gray',
            fillColor: 'lightgray',
            fillOpacity: 0.5,
            weight: 0.5,
            interactive: false // Desativa interações de mouse e mantém a mãozinha de arrastar o mapa
        }).addTo(window.aircraftMap);

        L.polygon(polygonUberlandiaLatLng, {
            color: 'gray',
            fillColor: 'lightgray',
            fillOpacity: 0.5,
            weight: 0.5,
            interactive: false
        }).addTo(window.aircraftMap);

        L.polygon(polygonAcademiaLatLng, {
            color: 'gray',
            fillColor: 'lightgray',
            fillOpacity: 0.5,
            weight: 0.5,
            interactive: false
        }).addTo(window.aircraftMap);
    }

    // Se a aeronave já tinha um marcador ativo, remove para redesenhar atualizado
    if (aircraft.marker && window.aircraftMap.hasLayer(aircraft.marker)) {
        window.aircraftMap.removeLayer(aircraft.marker);
    }

    // ==========================================
    // VERIFICAÇÃO DE RUMO PARA O ÍCONE
    // ==========================================
    let nomeImagemIcone = 'arq/planebcmap.png';
    let rotation = 0;

    if (aircraft.rumoMagnetic === '---') {
        nomeImagemIcone = 'arq/int.png'; // Usa a imagem alternativa se não tiver rumo
    } else {
        rotation = parseInt(aircraft.rumoMagnetic) - 22; // Mantém a rotação normal se tiver rumo
    }

    const planeIcon = L.divIcon({
        className: 'plane-div-icon',
        html: `<img src="${nomeImagemIcone}" style="transform: rotate(${rotation}deg); transform-origin:center;">`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
    });

    const planeMarker = L.marker(
        [aircraft.latitude, aircraft.longitude],
        { icon: planeIcon }
    ).addTo(window.aircraftMap);

    aircraft.marker = planeMarker;

    planeMarker.on('mouseover', function () {
        atualizarTitleRelativo(aircraft, planeMarker);
    });

    planeMarker.on('mouseout', function () {
        const el = planeMarker.getElement();
        const img = el ? el.querySelector('img') : null;
        if (img) img.removeAttribute('title');
    });

planeMarker.bindTooltip(
    `<div style="text-align:center">
        ${aircraft.identifier} ${aircraft.altitude}<br>
        ${aircraft.radial.replace('URB', '').replace('°', '')}° ${aircraft.distanciaNM.toFixed(0)}NM
    </div>`,
    {
        permanent: true,
        direction: "top",
        offset: [0, -15],
        className: "tooltip-aeronave"
    }
);

    // ==========================================
    // CLIQUE NO AVIÃO DO MAPA (INPUT FLUTUANTE)
    // ==========================================
    planeMarker.on('click', function(e) {
        L.DomEvent.stopPropagation(e);

        // Se o avião já tinha input aberto, o clique funciona como toggle (fecha)
        if (aircraft.inputMarker) {
            window.aircraftMap.removeLayer(aircraft.inputMarker);
            aircraft.inputMarker = null;
            limparEstimadosAtuais();
            window.aeronaveClicada = null;
            return;
        }
    
        // LIMPEZA: Fecha o input e os estimados de qualquer OUTRO avião ativo
        if (window.aeronavesExibidas) {
            window.aeronavesExibidas.forEach(ac => {
                if (ac.inputMarker) {
                    window.aircraftMap.removeLayer(ac.inputMarker);
                    ac.inputMarker = null;
                }
            });
        }
        limparEstimadosAtuais();
        window.aeronaveClicada = aircraft;

        // Abre o input com o botão "X" azul e redondo posicionado do lado de fora (à direita)
        const inputHtml = `
            <div style="position: relative; display: inline-flex; align-items: center;">
                <input type="text" class="input-estimado-plane" placeholder="" id="input_est_${aircraft.identifier}" maxlength="5" style="width: 53px; padding: 2px 4px; font-size: 11px; background-color: #ffffff !important; color: #000000 !important; border: 1px solid #ccc; border-radius: 3px; outline: none; box-sizing: border-box;">
                <button id="btn_clear_${aircraft.identifier}" style="position: absolute; left: 100%; margin-left: 4px; top: 50%; transform: translateY(-50%); width: 14px; height: 14px; background-color: #1771d1; color: white; border: none; border-radius: 50%; font-size: 10px; line-height: 14px; text-align: center; cursor: pointer; padding: 0; display: block; z-index: 9999;">×</button>
            </div>
        `;

        const inputIcon = L.divIcon({
            className: 'custom-input-container',
            html: inputHtml,
            iconSize: [66, 22],
            iconAnchor: [17, -22]
        });

        aircraft.inputMarker = L.marker([aircraft.latitude, aircraft.longitude], { icon: inputIcon }).addTo(window.aircraftMap);

        setTimeout(() => {
            const elInput = document.getElementById(`input_est_${aircraft.identifier}`);
            const btnClear = document.getElementById(`btn_clear_${aircraft.identifier}`);

            if (elInput) {
                elInput.focus();
                
                elInput.addEventListener('input', function() {
                    const val = elInput.value.trim().toUpperCase();
                    processarComandoEstimado(aircraft, val);
                });

                elInput.addEventListener('keydown', function(event) {
                    if (event.key === 'Enter') {
                        elInput.blur();
                    }
                });
            }

            if (btnClear) {
                btnClear.addEventListener('click', function(e) {
                    L.DomEvent.stopPropagation(e);
                    if (aircraft.inputMarker) {
                        window.aircraftMap.removeLayer(aircraft.inputMarker);
                        aircraft.inputMarker = null;
                    }
                    limparEstimadosAtuais();
                    window.aeronaveClicada = null;
                });
            }
        }, 100);
    });

    if (!window.markerSBUR || !window.aircraftMap.hasLayer(window.markerSBUR)) {
        window.markerSBUR = L.marker([sbur[1], sbur[0]]).addTo(window.aircraftMap);
    }

    const bounds = L.latLngBounds([[sbur[1], sbur[0]]]);
    window.aeronavesExibidas.forEach(ac => {
        bounds.extend([ac.latitude, ac.longitude]);
    });

    // Limpa as linhas antigas para reavaliar o cenário atualizado
    window.linhasSBUR.forEach(linha => window.aircraftMap.removeLayer(linha));
    window.linhasSBUR = [];
    window.linhasRumo.forEach(linha => window.aircraftMap.removeLayer(linha));
    window.linhasRumo = [];

    // ==========================================
    // LÓGICA DE EXIBIÇÃO DAS LINHAS
    // ==========================================
    
    // 1. Sempre desenha a linha conectando cada aeronave até SBUR
    window.aeronavesExibidas.forEach(ac => {
        const linhaSBUR = L.polyline(
            [
                [sbur[1], sbur[0]],
                [ac.latitude, ac.longitude]
            ],
            { 
                color: '#7fb0d4',
                weight: 3
            }
        ).addTo(window.aircraftMap);

        window.linhasSBUR.push(linhaSBUR);
    });

    // 2. Se houver 2 ou mais aeronaves, calcula a linha do nariz mas mantém oculta com weight: 0
    if (window.aeronavesExibidas.length >= 2) {
        window.aeronavesExibidas.forEach(ac => {
            const rumo = parseInt(ac.rumoMagnetic);
            if (isNaN(rumo)) return;

            const rumoVerdadeiroCompensado = (rumo - 22 + 360) % 360;

            const destino = turf.destination(
                turf.point([ac.longitude, ac.latitude]),
                500,
                rumoVerdadeiroCompensado,
                { units: 'kilometers' }
            );

            const linhaNariz = L.polyline(
                [
                    [ac.latitude, ac.longitude],
                    [
                        destino.geometry.coordinates[1],
                        destino.geometry.coordinates[0]
                    ]
                ],
                {
                    color: '#7fb0d4',
                    weight: 0 // Oculta a linha do nariz mantendo a lógica ativa
                }
            ).addTo(window.aircraftMap);

            window.linhasRumo.push(linhaNariz);
        });
    }
        
    window.aircraftMap.fitBounds(bounds, {
        paddingTopLeft: [90, 90],
        paddingBottomRight: [50, 50]
    });

    setTimeout(() => {
        window.aircraftMap.invalidateSize();
    }, 100);
}

async function buscarAeronavesProximas() {
    limparMapaCompleto();

    const sburLongitude = sbur[0];
    const sburLatitude = sbur[1];

    imagemCarregamento.style.display = 'block';

    try {
        let ac = [];
        let data = null;

        // Tenta consumir cada endpoint da lista até encontrar um que retorne aeronaves
        for (const url of API_PROVIDERS) {
            try {
                const response = await fetch(url);
                if (!response.ok) continue;

                const resData = await response.json();
                if (resData && resData.ac && resData.ac.length > 0) {
                    data = resData;
                    ac = resData.ac;
                    break; // Sucesso: encontrou dados válidos
                }
            } catch (e) {
                console.warn(`Falha na busca pelo endpoint ${url}:`, e);
            }
        }

        if (!ac.length) {
            mensagemCarregamento.textContent = 'NIL';
            imagemCarregamento.style.display = 'none';
            resultadoTable.style.display = 'none';
            return;
        }

        const aircraftData = [];

        ac.forEach(aircraft => {
            const latitude = aircraft.lat;
            const longitude = aircraft.lon;

            let dentroPoligono = false;

            if (latitude != null && longitude != null) {
                const point = turf.point([longitude, latitude]);
                dentroPoligono = turf.booleanPointInPolygon(point, polygon);
            }

            const callsign = aircraft.flight || '';
            const registration = aircraft.r || '';
            const identifier = callsign || registration || '------';

            const altitudePes =
                aircraft.alt_baro != null && !isNaN(Number(aircraft.alt_baro))
                    ? Math.round(Number(aircraft.alt_baro))
                    : '';
            const velocidadKnots = aircraft.gs != null ? Math.round(aircraft.gs) : '';
            const heading = aircraft.track != null ? Math.round(aircraft.track) : null;

            const aircraftType = (aircraft.t || aircraft.type || '').replace("adsb_icao", "----");
            const squawkCode = aircraft.squawk || '----';

            let radialSburStr = '---';
            let distanciaSburNM = Infinity;
            let rumoMagneticCalcStr = '---';

            if (latitude != null && longitude != null) {
                const aircraftPoint = turf.point([longitude, latitude]);
                const sburPoint = turf.point([sburLongitude, sburLatitude]);

                const bearingTrue = turf.bearing(sburPoint, aircraftPoint);

                radialSburStr = Math.round((bearingTrue - declinacaoSBUR + 360) % 360)
                    .toString().padStart(3, '0');

                const distanceKM = turf.distance(sburPoint, aircraftPoint, { units: 'kilometers' });
                distanciaSburNM = distanceKM * 0.539957;

                if (heading != null && !isNaN(heading)) {
                    rumoMagneticCalcStr = Math.round((heading + 22 + 360) % 360)
                        .toString().padStart(3, '0');
                }
            }

            let flStr = '----';
            let flightLevel = null;

            if (altitudePes !== '') {
                flightLevel = Math.floor(altitudePes / 100);
                let flStrTemp = flightLevel.toString().padStart(3, '0');

                if (flStrTemp[2] === '9') {
                    flightLevel = Math.ceil(flightLevel / 10) * 10;
                    flStrTemp = flightLevel.toString().padStart(3, '0');
                }

                const rate = aircraft.baro_rate;

                if (rate == null || Math.abs(rate) <= 400) {
                    flStr = 'F' + flStrTemp;
                }
                else if (rate < -400) {
                    flStr = `<span style="vertical-align: middle; display: inline-block; margin-top: -2px;">↘</span>` + flStrTemp;
                }
                else if (rate > 400) {
                    flStr = `<span style="vertical-align: middle; display: inline-block; margin-top: -2px;">↗</span>` + flStrTemp;
                }
            }

            aircraftData.push({
                identifier,
                callsign,
                registration,
                aircraftType,
                altitude: flStr,
                velocidade: velocidadKnots || '---',
                squawkCode,
                radial: 'URB' + radialSburStr + '°',
                distanciaNM: distanciaSburNM,
                dentroPoligono,
                flightLevel,
                baro_rate: aircraft.baro_rate,
                rumoMagnetic: rumoMagneticCalcStr,
                latitude,
                longitude
            });
        });

        aircraftData.sort((a, b) => a.distanciaNM - b.distanciaNM);

        resultadoTableBody.innerHTML = '';

        let existeAeronaveDestacada = false;

        aircraftData.forEach(aircraft => {
            const row = resultadoTableBody.insertRow();

            const identifierCell = row.insertCell();
            identifierCell.textContent = aircraft.identifier;



            
            if (aircraft.callsign && aircraft.registration) {
                if (aircraft.identifier === aircraft.callsign) {
                    identifierCell.title = `${aircraft.registration}`;
                } else {
                    identifierCell.title = `Voo: ${aircraft.callsign}`;
                }
            }

            const altitudeNaTabela = aircraft.altitude;

            const nivelDeVooAbaixoDe195 =
                aircraft.flightLevel != null &&
                aircraft.flightLevel <= 195;

            if (aircraft.dentroPoligono && nivelDeVooAbaixoDe195) {
                identifierCell.classList.add('dentro-poligono-e-abaixo-f195');
                existeAeronaveDestacada = true;
            }

            row.insertCell().textContent = aircraft.aircraftType;
            
            const altitudeCell = row.insertCell();
            altitudeCell.innerHTML = altitudeNaTabela;

            if (aircraft.baro_rate != null && Math.abs(aircraft.baro_rate) > 400) {
                altitudeCell.style.cursor = 'progress';
                altitudeCell.title = Math.abs(Math.round(aircraft.baro_rate)) + ' FT/MIN';
            } else {
                altitudeCell.style.cursor = 'default';
            }
            
            row.insertCell().textContent = aircraft.velocidade + 'KT';
            row.insertCell().textContent = aircraft.squawkCode;
            row.insertCell().textContent = aircraft.radial;

            row.insertCell().textContent =
                isFinite(aircraft.distanciaNM)
                    ? aircraft.distanciaNM.toFixed(0) + 'NM'
                    : '---NM';

            row.insertCell().textContent = 'RM' + aircraft.rumoMagnetic + '°';

            const planeCell = row.insertCell();

            const planeImg = document.createElement('img');
            planeImg.src = 'arq/plane.png';

            planeImg.width = 16;
            planeImg.height = 16;

            planeImg.style.cursor = 'pointer';
            planeImg.style.transformOrigin = 'center';
            planeImg.style.transform =
                aircraft.rumoMagnetic !== '---'
                    ? `rotate(${parseInt(aircraft.rumoMagnetic) - 22}deg)`
                    : 'rotate(0deg)';

            planeImg.addEventListener('click', function () {
                abrirMapaAeronave(aircraft);
            });

            planeCell.appendChild(planeImg);
        });

        document.title = existeAeronaveDestacada
            ? 'Radial e distância (✈️ na TMA)'
            : 'Radial e distância';

        resultadoTable.style.display = 'table';
        imagemCarregamento.style.display = 'none';

        // GATILHO DO BOTÃO DE FECHAR (X)
        setTimeout(() => {
            const elementosDoMapa = document.querySelectorAll('#map button, #map .custom-close, #map div, .leaflet-control-container div');
            elementosDoMapa.forEach(el => {
                if (el.textContent.trim() === 'X') {
                    el.addEventListener('click', () => {
                        limparMapaCompleto();
                        document.getElementById('map').style.display = 'none';
                    });
                }
            });
        }, 500);

    } catch (err) {
        console.error(err);
        mensagemCarregamento.textContent = 'Erro';
        imagemCarregamento.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', buscarAeronavesProximas);

// =========================================================
// FUNÇÕES AUXILIARES DE CÁLCULO E EXIBIÇÃO DE ESTIMADOS
// =========================================================
async function processarComandoEstimado(aircraft, comando) {
    limparEstimadosAtuais();

    if (!comando) return;

    let termo = comando.trim().toUpperCase();
    if (!termo) return;

    let destLat = null, destLng = null, nomePonto = termo;
    let distFixoNM = 0;
    let pontoAviao = turf.point([aircraft.longitude, aircraft.latitude]);
    let pontoDestino = null;

    const gs = parseFloat(aircraft.velocidade);
    if (isNaN(gs) || gs <= 0) return;

    // ==========================================
    // CÁLCULO DE CRUZAMENTO DA TMA (QUANDO DIGITADO "TMAUR")
    // ==========================================
 if (termo === 'TMA') {
        const heading = parseInt(aircraft.rumoMagnetic);
        if (isNaN(heading)) return;

        // Alinha exatamente com a rotação usada no ícone do avião (- 22°)
        const rumoVerdadeiroCompensado = (heading - 22 + 360) % 360;

        // Garante a projeção correta a partir das coordenadas geográficas atuais do marcador
        const pontoAtualCoords = [aircraft.longitude, aircraft.latitude];
        const pontoDestinoProj = turf.destination(turf.point(pontoAtualCoords), 500, rumoVerdadeiroCompensado, { units: 'kilometers' });
        
        const linhaVoo = turf.lineString([
            pontoAtualCoords,
            pontoDestinoProj.geometry.coordinates
        ]);

        // Transforma o polígono da TMA em linha de contorno
        const linhaPoligono = turf.polygonToLine(polygon);
        const intersecoes = turf.lineIntersect(linhaVoo, linhaPoligono);

        if (!intersecoes.features || intersecoes.features.length === 0) return;

        // Pega a interseção mais próxima à frente do avião
        let menorDistancia = Infinity;
        let coordsCruzamento = null;

        intersecoes.features.forEach(feat => {
            const dist = turf.distance(pontoAviao, feat, { units: 'nauticalmiles' });
            if (dist > 0.5 && dist < menorDistancia) {
                menorDistancia = dist;
                coordsCruzamento = feat.geometry.coordinates; // [lng, lat]
            }
        });

        if (!coordsCruzamento) return;

        destLat = coordsCruzamento[1];
        destLng = coordsCruzamento[0];
        distFixoNM = menorDistancia;
        nomePonto = 'TMA';
        pontoDestino = turf.point([destLng, destLat]);

    } else {
        // Lógica mantida para Fixos, SBUL, SBUR e ICAO de 4 letras
        if (termo.length < 4 || termo.length > 5) return;

        if (termo === 'SBUL') {
            destLat = -18.883611;
            destLng = -48.225278;
        } else if (termo === 'SBUR') {
            destLat = sbur[1];
            destLng = sbur[0];
        } else if (termo.length === 5 && typeof fixes !== 'undefined' && fixes.length > 0) {
            const fixEncontrado = fixes.find(f => f.ident === termo);
            if (fixEncontrado) {
                destLat = fixEncontrado.lat;
                destLng = fixEncontrado.lng;
            }
        } else if (termo.length === 4) {
            try {
                const apiUrl = `https://aisweb.decea.mil.br/api/?apiKey=1505393075&apiPass=1f301b84-0a7c-11ed-9f5b-0050569ac2e1&area=rotaer&icaoCode=${termo}`;
                const response = await fetch(apiUrl);
                const xmlText = await response.text();
                
                const parser = new DOMParser();
                const xmlDoc = parser.parseFromString(xmlText, "text/xml");

                destLat = parseFloat(
                    xmlDoc.querySelector("lat")?.textContent ||
                    xmlDoc.querySelector("latRotaer")?.textContent
                );
                destLng = parseFloat(
                    xmlDoc.querySelector("lng")?.textContent ||
                    xmlDoc.querySelector("lngRotaer")?.textContent
                );

                if (isNaN(destLat) || isNaN(destLng)) {
                    destLat = null;
                    destLng = null;
                }
            } catch (e) {
                destLat = null;
                destLng = null;
            }
        }

        if (destLat === null || destLng === null) return;

        pontoDestino = turf.point([destLng, destLat]);
        const distFixoKM = turf.distance(pontoAviao, pontoDestino, { units: 'kilometers' });
        distFixoNM = distFixoKM * 0.539957;
    }

    desenharCenarioEstimado(destLat, destLng, nomePonto, distFixoNM, gs, pontoAviao, pontoDestino);
}

function desenharCenarioEstimado(latFixo, lngFixo, nomePonto, distFixoNM, gs, pontoAviao, pontoDestino) {
    

    // 1. Cálculo do Estimado (Minutos e Hora de Chegada em UTC)
    const tempoHorasFixo = distFixoNM / gs;
    const minFixo = Math.round(tempoHorasFixo * 60);
    const agoraFixo = new Date();
    agoraFixo.setMinutes(agoraFixo.getMinutes() + minFixo);
    const horaFixoStr = `${agoraFixo.getUTCHours().toString().padStart(2, '0')}:${agoraFixo.getUTCMinutes().toString().padStart(2, '0')}`;
    

    // Linha 1 padrão
    let textoFixo = `${nomePonto} +${minFixo.toString().padStart(2, '0')}' ${horaFixoStr}`;

    // 2. EXCLUSIVO PARA SBUL: Adiciona a Radial ULD e a Distância
    if (nomePonto === 'SBUL') {
        // Distância arredondada em NM
        const distNM = Math.round(distFixoNM);

        // Direção verdadeira de SBUL para o Avião (Radial)
        const bearingVerdadeiro = turf.bearing(pontoDestino, pontoAviao);

        // Aplicação da declinação magnética (-22°): Radial Magnética = (RV - (-22)) % 360
        const radialMag = Math.round((bearingVerdadeiro + 22 + 360) % 360);
        const radialStr = radialMag.toString().padStart(3, '0');

        // Adiciona a segunda linha formatada
        textoFixo += `<br>ULD${radialStr}º ${distNM}NM`;
    }

    // Criar o Marcador no Mapa
    const iconFixo = L.divIcon({
        className: 'ponto-marcador-icon',
        iconSize: [8, 8],
        iconAnchor: [4, 4]
    });

    const markerFixo = L.marker([latFixo, lngFixo], { icon: iconFixo }).addTo(window.aircraftMap);
    
    markerFixo.bindTooltip(textoFixo, {
        permanent: true,
        direction: "right",
        offset: [10, 0],
        className: "tooltip-estimado-resultado"
    });
    
    window.estimadosMarkers.push(markerFixo);

    // Ajuste de zoom do mapa
    if (window.aircraftMap) {
        const boundsAtual = L.latLngBounds([[sbur[1], sbur[0]]]);
        
        if (window.aeronavesExibidas) {
            window.aeronavesExibidas.forEach(ac => boundsAtual.extend([ac.latitude, ac.longitude]));
        }
        boundsAtual.extend([latFixo, lngFixo]);

        window.aircraftMap.fitBounds(boundsAtual, {
            paddingTopLeft: [90, 90],
            paddingBottomRight: [50, 50]
        });
    }
}
