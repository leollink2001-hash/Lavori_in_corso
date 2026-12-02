
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

import { OrbitControls } from 'https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/controls/OrbitControls.js';

// =====================================================
// CONFIGURAZIONE
// =====================================================

const OBJ_FILE = './icosid.obj';

const viewer = document.getElementById('viewer');
const status = document.getElementById('status');

let scene, camera, renderer, controls;

let modelGroup;
let pyramidGroup;
let edgeGroup;

let originalFaces = [];
let centeredVertices = [];

let modelRadius = 1;

// =====================================================
// INIZIALIZZAZIONE THREE.JS
// =====================================================

function init() {

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x171923);

    camera = new THREE.PerspectiveCamera(
        45,
        viewer.clientWidth / viewer.clientHeight,
        0.01,
        10000
    );

    renderer = new THREE.WebGLRenderer({
        antialias: true
    });

    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(viewer.clientWidth, viewer.clientHeight);

    renderer.outputColorSpace = THREE.SRGBColorSpace;

    viewer.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);

    controls.enableDamping = true;
    controls.dampingFactor = 0.06;

    controls.enableZoom = true;
    controls.enablePan = true;

    // Illuminazione

    const ambientLight = new THREE.AmbientLight(
        0xffffff,
        1.5
    );

    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(
        0xffffff,
        2
    );

    directionalLight.position.set(5, 8, 10);
    scene.add(directionalLight);

    // Gruppi geometrici

    modelGroup = new THREE.Group();
    pyramidGroup = new THREE.Group();
    edgeGroup = new THREE.Group();

    scene.add(modelGroup);
    scene.add(pyramidGroup);
    scene.add(edgeGroup);

    // Assi cartesiani

    const axes = new THREE.AxesHelper(1);
    axes.name = 'axes';
    scene.add(axes);

    // Caricamento modello

    loadOBJ();

    // Animazione

    animate();
}

// =====================================================
// LETTURA DEL FILE OBJ
// =====================================================

async function loadOBJ() {

    try {

        status.textContent = 'Caricamento di icosid.obj...';

        const response = await fetch(OBJ_FILE);

        if (!response.ok) {
            throw new Error('Impossibile trovare icosid.obj');
        }

        const text = await response.text();

        parseOBJ(text);

        status.textContent = 'Modello caricato correttamente';

    } catch (error) {

        console.error(error);

        status.textContent = 'Errore: ' + error.message;

    }
}

// =====================================================
// PARSER OBJ
// =====================================================

function parseOBJ(text) {

    const vertices = [];
    const faces = [];

    const lines = text.split(/\r?\n/);

    for (const line of lines) {

        const trimmed = line.trim();

        if (trimmed.startsWith('v ')) {

            const values = trimmed.split(/\s+/);

            vertices.push(
                new THREE.Vector3(
                    parseFloat(values[1]),
                    parseFloat(values[2]),
                    parseFloat(values[3])
                )
            );

        }

        else if (trimmed.startsWith('f ')) {

            const values = trimmed.split(/\s+/).slice(1);

            const indices = values.map(value => {

                const index = parseInt(value.split('/')[0], 10);

                // Gli indici negativi nell'OBJ sono relativi
                // all'ultimo vertice dichiarato.

                return index > 0
                    ? index - 1
                    : vertices.length + index;

            });

            if (indices.length >= 3) {
                faces.push(indices);
            }

        }

    }

    if (vertices.length === 0 || faces.length === 0) {
        throw new Error('Il file OBJ non contiene una geometria valida');
    }

    // Centro geometrico tramite bounding box

    const box = new THREE.Box3();

    vertices.forEach(vertex => box.expandByPoint(vertex));

    const center = box.getCenter(new THREE.Vector3());

    centeredVertices = vertices.map(vertex =>
        vertex.clone().sub(center)
    );

    // Correggiamo il verso delle normali:
    // devono essere rivolte verso l'esterno.

    originalFaces = faces.map(indices => {

        const points = indices.map(i => centeredVertices[i]);

        const faceCenter = calculateCenter(points);

        let normal = calculateNormal(points);

        if (normal.dot(faceCenter) < 0) {
            indices = [...indices].reverse();
        }

        return indices;
    });

    // Raggio del modello

    const centeredBox = new THREE.Box3();

    centeredVertices.forEach(vertex =>
        centeredBox.expandByPoint(vertex)
    );

    modelRadius = centeredBox.getBoundingSphere(
        new THREE.Sphere()
    ).radius;

    // Costruzione geometria

    buildModel();

    updateParameterValues();
    buildPyramids();

    updateStatistics();

    // Inquadratura iniziale

    camera.position.set(
        modelRadius * 2.5,
        modelRadius * 1.8,
        modelRadius * 3.5
    );

    camera.near = Math.max(modelRadius / 1000, 0.001);
    camera.far = modelRadius * 100;
    camera.updateProjectionMatrix();

    controls.target.set(0, 0, 0);
    controls.update();

    // Dimensione assi cartesiani

    scene.getObjectByName('axes').scale.setScalar(modelRadius * 1.5);

}


function lengthToColor(length, s) {
    const t = THREE.MathUtils.clamp(length / s, 0, 2);

    let r = 0;
    let g = 0;
    let b = 0;

    if (t <= 2 / 3) {
        r = t * 1.5;
    } else if (t <= 4 / 3) {
        r = 1;
        g = (t - 2 / 3) * 1.5;
    } else {
        r = 1;
        g = 1;
        b = (t - 4 / 3) * 1.5;
    }

    return new THREE.Color(r, g, b);
}

// =====================================================
// FUNZIONI GEOMETRICHE
// =====================================================

function calculateCenter(points) {

    const center = new THREE.Vector3();

    points.forEach(point => center.add(point));

    return center.divideScalar(points.length);

}

function calculateNormal(points) {

    const a = points[0];
    const b = points[1];
    const c = points[2];

    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);

    return new THREE.Vector3()
        .crossVectors(ab, ac)
        .normalize();

}

function averageEdgeLength(points) {

    let total = 0;

    for (let i = 0; i < points.length; i++) {

        const next = (i + 1) % points.length;

        total += points[i].distanceTo(points[next]);

    }

    return total / points.length;

}

// =====================================================
// COSTRUZIONE ICOSIDODECAEDRO
// =====================================================

function buildModel() {

    modelGroup.clear();
    edgeGroup.clear();

    originalFaces.forEach(indices => {

        const points = indices.map(i => centeredVertices[i]);

        const geometry = new THREE.BufferGeometry();

        const positions = [];

        // Triangolazione a ventaglio.
        // Conserviamo comunque i vertici originali
        // nella struttura originalFaces.

        for (let i = 1; i < points.length - 1; i++) {

            positions.push(
                points[0].x, points[0].y, points[0].z,
                points[i].x, points[i].y, points[i].z,
                points[i + 1].x, points[i + 1].y, points[i + 1].z
            );

        }

        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3)
        );

        geometry.computeVertexNormals();

        let color;

        if (indices.length === 3) {
            color = 0x478bd1;
        }

        else if (indices.length === 5) {
            color = 0x45aa82;
        }

        else {
            color = 0x999999;
        }

        const material = new THREE.MeshStandardMaterial({

            color: color,

            roughness: 0.65,
            metalness: 0.1,

            side: THREE.DoubleSide,
            flatShading: true

        });

        const mesh = new THREE.Mesh(geometry, material);

        mesh.userData.faceType = indices.length;

        modelGroup.add(mesh);

        // Spigoli della faccia originale

        const edgePoints = [];

        for (let i = 0; i < points.length; i++) {

            const next = (i + 1) % points.length;

            edgePoints.push(points[i], points[next]);

        }

        const edgeGeometry = new THREE.BufferGeometry()
            .setFromPoints(edgePoints);

        const edgeMaterial = new THREE.LineBasicMaterial({
            color: 0x161b29
        });

        const edges = new THREE.LineSegments(
            edgeGeometry,
            edgeMaterial
        );

        edgeGroup.add(edges);

    });

}


function updateParameterValues() {
    const l = parseFloat(
        document.getElementById('commonL').value
    );

    const triAlpha = parseFloat(
        document.getElementById('triAlpha').value
    );

    // Calcolo dei parametri derivati
    const x = Math.sqrt(
        l * l - Math.pow((1 - l) / 2, 2)
    );

    const triY = Math.sqrt(
        l * l - Math.pow(Math.sqrt(3) / 3, 2)
    );

    const pentaY = Math.sqrt(
        l * l - Math.pow(0.85065, 2)
    );

    const pentaAlpha = (180 - 37.3744) - triAlpha;

    // Aggiornamento dei valori mostrati
    document.getElementById('commonLValue').textContent =
        l.toFixed(3);

    document.getElementById('commonXValue').textContent =
        x.toFixed(3);

    document.getElementById('triYValue').textContent =
        triY.toFixed(3);

    document.getElementById('triAlphaValue').textContent =
        triAlpha + '°';

    document.getElementById('pentaYValue').textContent =
        pentaY.toFixed(3);

    document.getElementById('pentaAlphaValue').textContent =
        pentaAlpha.toFixed(3) + '°';
}



// =====================================================
// COSTRUZIONE PIRAMIDI
// =====================================================


function buildPyramids() {

    pyramidGroup.clear();

    // Legge i parametri dei due tipi di faccia

    const l = parseFloat(
        document.getElementById('commonL').value
    );

    const solidEdgeLength = averageEdgeLength(
        originalFaces[0].map(i => centeredVertices[i])
    );

    const L = parseFloat(
        document.getElementById('commonL').value
    ) * solidEdgeLength;

    const x = Math.sqrt(
        l * l - Math.pow((1 - l) / 2, 2)
    ) * solidEdgeLength;

    const triY = Math.sqrt(
        l * l - Math.pow(Math.sqrt(3) / 3, 2)
    ) * solidEdgeLength;

    const pentaY = Math.sqrt(
        l * l - Math.pow(0.85065, 2)
    ) * solidEdgeLength;

    const triAlpha = parseFloat(
        document.getElementById('triAlpha').value
    );

    const pentaAlpha = (180 - 37.3744) - triAlpha;

    const params = {
        3: {
            x: x,
            y: triY,
            alpha: triAlpha
        },
        5: {
            x: x,
            y: pentaY,
            alpha: pentaAlpha
        }
    };


    originalFaces.forEach(indices => {

        const n = indices.length;

        // Per ora lavoriamo solo con triangoli e pentagoni

        if (n !== 3 && n !== 5) return;

        const p = params[n];

        // Vertici originali della faccia

        const points = indices.map(i =>
            centeredVertices[i].clone()
        );

        // Centro e normale della faccia

        const baseCenter = calculateCenter(points);

        const normal = calculateNormal(points);

        // Lunghezza media del lato

        const l = averageEdgeLength(points);

        // Parametri dimensionali reali

        const x = p.x;
        const y = p.y;

        const alpha = THREE.MathUtils.degToRad(p.alpha);

        // Spostamento verso l'alto

        const verticalOffset = x * Math.sin(alpha);

        // Spostamento verso l'esterno

        const outwardOffset = x * Math.cos(alpha);

        // =================================================
        // COSTRUZIONE DEL PERIMETRO MODIFICATO
        // =================================================

        const boundary = [];

        for (let i = 0; i < n; i++) {

            const next = (i + 1) % n;

            const A = points[i];
            const B = points[next];

            // Direzione del lato

            const edgeDirection = new THREE.Vector3()
                .subVectors(B, A)
                .normalize();

            // Direzione esterna, perpendicolare al lato
            // e contenuta nel piano della faccia

            const outwardDirection = new THREE.Vector3()
                .crossVectors(edgeDirection, normal)
                .normalize();

            // Due punti aggiuntivi 

            const M = A.clone().add(B).multiplyScalar(0.5);

            const Q1 = M.clone().add(
                edgeDirection.clone().multiplyScalar(-L / 2)
            );

            const Q2 = M.clone().add(
                edgeDirection.clone().multiplyScalar(L / 2)
            );

            // Spostamento di entrambi i punti

            const displacement = outwardDirection
                .multiplyScalar(outwardOffset)
                .add(
                    normal.clone().multiplyScalar(verticalOffset)
                );

            Q1.add(displacement);
            Q2.add(displacement);

            // Sequenza ordinata dei vertici del perimetro

            boundary.push(A.clone());
            boundary.push(Q1);
            boundary.push(Q2);

        }

        // =================================================
        // VERTICE CENTRALE
        // =================================================

        const apex = baseCenter.clone().add(
            normal.clone().multiplyScalar(y)
        );

        // =================================================
        // COSTRUZIONE DELLA SUPERFICIE
        // =================================================

        const positions = [];

        // Ogni vertice consecutivo del perimetro
        // viene collegato all'apice centrale.

        for (let i = 0; i < boundary.length; i++) {

            const A = boundary[i];

            const B = boundary[
                (i + 1) % boundary.length
            ];

            positions.push(

                A.x, A.y, A.z,

                B.x, B.y, B.z,

                apex.x, apex.y, apex.z

            );

        }

        const geometry = new THREE.BufferGeometry();

        geometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(positions, 3)
        );

        geometry.computeVertexNormals();

        // Colori diversi per le due tipologie

        const color = n === 3
            ? 0xffb347
            : 0xc27bdf;

        const material = new THREE.MeshStandardMaterial({

            color: color,

            roughness: 0.5,
            metalness: 0.1,

            side: THREE.DoubleSide,
            flatShading: true

        });

        const mesh = new THREE.Mesh(
            geometry,
            material
        );

        pyramidGroup.add(mesh);

        // =================================================
        // SPIGOLI
        // =================================================

        const edgePoints = [];

        for (let i = 0; i < boundary.length; i++) {

            const A = boundary[i];

            const B = boundary[
                (i + 1) % boundary.length
            ];

            // Perimetro

            edgePoints.push(A, B);

            // Collegamento al vertice centrale

            edgePoints.push(A, apex);

        }

        const edgeGeometry = new THREE.BufferGeometry()
            .setFromPoints(edgePoints);

        const edgeMaterial = new THREE.LineBasicMaterial({
            color: 0x292333
        });

        const lines = new THREE.LineSegments(
            edgeGeometry,
            edgeMaterial
        );

        pyramidGroup.add(lines);

    });

    // Rispetta lo stato di visibilità degli spigoli

    const edgesVisible =
        document.getElementById('showEdges').checked;

    pyramidGroup.children.forEach(child => {

        if (child instanceof THREE.LineSegments) {
            child.visible = edgesVisible;
        }

    });

}


// =====================================================
// STATISTICHE
// =====================================================

function updateStatistics() {

    let triangles = 0;
    let pentagons = 0;
    let others = 0;

    originalFaces.forEach(face => {

        if (face.length === 3) {
            triangles++;
        }

        else if (face.length === 5) {
            pentagons++;
        }

        else {
            others++;
        }

    });

    document.getElementById('triCount').textContent = triangles;

    document.getElementById('pentaCount').textContent = pentagons;

    document.getElementById('otherCount').textContent = others;

}

// =====================================================
// CONTROLLI INTERFACCIA
// =====================================================

// Visibilità modello

document.getElementById('showModel').addEventListener(
    'change',
    event => {
        modelGroup.visible = event.target.checked;

        edgeGroup.visible =
            event.target.checked &&
            document.getElementById('showEdges').checked;
    }
);

document.getElementById('showEdges').addEventListener(
    'change',
    event => {
        edgeGroup.visible =
            event.target.checked &&
            document.getElementById('showModel').checked;

        pyramidGroup.children.forEach(child => {
            if (child instanceof THREE.LineSegments) {
                child.visible = event.target.checked;
            }
        });
    }
);

// Visibilità piramidi

document.getElementById('showPyramids').addEventListener(
    'change',
    event => {

        pyramidGroup.visible = event.target.checked;

    }
);


// Altezza piramidi


const sliderIds = [
    'commonL',
    'triAlpha',
];

sliderIds.forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
        updateParameterValues();
        buildPyramids();
    });
});


// =====================================================
// RIDIMENSIONAMENTO FINESTRA
// =====================================================

window.addEventListener('resize', () => {

    camera.aspect = viewer.clientWidth / viewer.clientHeight;

    camera.updateProjectionMatrix();

    renderer.setSize(
        viewer.clientWidth,
        viewer.clientHeight
    );

});

// =====================================================
// ANIMAZIONE
// =====================================================

function animate() {

    requestAnimationFrame(animate);

    controls.update();

    renderer.render(scene, camera);

}

// =====================================================
// AVVIO
// =====================================================

init();
