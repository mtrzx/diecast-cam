// Edite aqui os ângulos: a ordem é a ordem das fotos.
// As 7 vistas da folha de referência (frente, 3/4, laterais, traseira, cima).
// [nome, dica, giro do carrinho em graus (0 = frente para a câmera), altura da câmera em graus (0 = nível da mesa, 90 = por cima)]
const ANGLES = [
  ['frente', 'Gire o prato até 0° (frente para a câmera)', 0, 10],
  ['34-frente', 'Gire o prato até 45°', 45, 10],
  ['lateral-dir', 'Gire o prato até 90°', 90, 10],
  ['34-traseira', 'Gire o prato até 135°', 135, 10],
  ['traseira', 'Gire o prato até 180°', 180, 10],
  ['lateral-esq', 'Gire o prato até 270°', 270, 10],
  ['cima', 'Frente para cima da tela e celular por cima, apontando para baixo', 180, 90],
];

// Caixa 3D do carrinho: comprimento, altura, largura (proporção típica de 1:64)
const CAR = [1, 0.32, 0.42];
const EDGES = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
const FACES = [ // [cantos, normal]; a primeira é a frente do carrinho
  [[1,3,7,5], [1,0,0]], [[0,2,6,4], [-1,0,0]], [[2,3,7,6], [0,1,0]],
  [[0,1,5,4], [0,-1,0]], [[4,5,7,6], [0,0,1]], [[0,1,3,2], [0,0,-1]],
];

// Projeta a caixa vista pela câmera e devolve o SVG (viewBox 400x300 = tela 4:3)
function boxSvg(yaw, elev) {
  const a = (yaw - 90) * Math.PI / 180, e = elev * Math.PI / 180;
  const cam = ([x, y, z]) => {
    const wx = x * Math.cos(a) + z * Math.sin(a), wz = -x * Math.sin(a) + z * Math.cos(a);
    return [wx, y * Math.cos(e) - wz * Math.sin(e), y * Math.sin(e) + wz * Math.cos(e)];
  };
  const [L, H, W] = CAR;
  const P = [...Array(8)].map((_, i) => {
    const [x, y, z] = cam([(i & 1 ? .5 : -.5) * L, (i & 2 ? .5 : -.5) * H, (i & 4 ? .5 : -.5) * W]);
    const f = 8 / (8 - z);  // perspectiva leve
    return [x * f, y * f];
  });
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const s = Math.min(320 / (Math.max(...xs) - Math.min(...xs)), 220 / (Math.max(...ys) - Math.min(...ys)));
  const S = P.map(([x, y]) => [200 + (x - cx) * s, 150 - (y - cy) * s].map(n => n.toFixed(1)).join(','));
  const hidden = EDGES.map(([i, j]) => `<line x1="${S[i].split(',')[0]}" y1="${S[i].split(',')[1]}" x2="${S[j].split(',')[0]}" y2="${S[j].split(',')[1]}"/>`).join('');
  const faces = FACES.map(([c, n], k) => cam(n)[2] > 1e-6
    ? `<polygon class="${k === 0 ? 'nose' : 'face'}" points="${c.map(i => S[i]).join(' ')}"/>` : '').join('');
  const [nx1, ny1] = S[3].split(','), [nx2, ny2] = S[7].split(',');  // borda de cima da frente, sempre em vermelho
  return `<g class="hidden">${hidden}</g>${faces}<line class="nose-edge" x1="${nx1}" y1="${ny1}" x2="${nx2}" y2="${ny2}"/>`;
}

const $ = id => document.getElementById(id);
const video = $('video'), ghost = $('ghost');
let shots = [];            // fotos do carrinho atual: { name, blob, url }
let ghosts = [];           // shortcut: guia só fica na memória, some ao fechar o app; usar IndexedDB se precisar persistir
let ghostOn = true;

async function startCamera() {
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 4032 }, height: { ideal: 3024 } },
      audio: false,
    });
  } catch (e) {
    $('err').textContent = 'Câmera indisponível: ' + e.message + ' (precisa de HTTPS e permissão).';
  }
}

function slug(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'carrinho';
}

function render() {
  const i = shots.length;
  const finished = i >= ANGLES.length;
  $('cam').style.display = finished ? 'none' : '';
  $('done').style.display = finished ? 'block' : 'none';
  $('back').disabled = i === 0;
  if (finished) {
    $('step2').textContent = `${shots.length} fotos prontas`;
    $('thumbs').replaceChildren(...shots.map(s => Object.assign(new Image(), { src: s.url })));
    return;
  }
  $('step').textContent = `${i + 1} de ${ANGLES.length} · ${ANGLES[i][0]}`;
  $('hint').textContent = ANGLES[i][1];
  $('box').innerHTML = boxSvg(ANGLES[i][2], ANGLES[i][3]);
  $('box').style.display = ghostOn ? '' : 'none';
  const g = ghostOn && ghosts[i];  // não dá para testar ghost.src: '' vira a URL da página
  if (g) ghost.src = g;
  ghost.style.display = g ? '' : 'none';
}

function shoot() {
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || $('shoot').disabled) return;
  $('shoot').disabled = true;  // gerar o JPEG leva ~1s; sem isso um toque duplo grava 2x o mesmo ângulo
  // recorta em 4:3 centralizado, igual ao que aparece na tela
  const cw = Math.min(w, h * 4 / 3), ch = cw * 3 / 4;
  const c = Object.assign(document.createElement('canvas'), { width: cw, height: ch });
  c.getContext('2d').drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
  c.toBlob(blob => {
    const i = shots.length;
    const name = `${slug($('car').value)}_${String(i + 1).padStart(2, '0')}-${ANGLES[i][0]}.jpg`;
    const url = URL.createObjectURL(blob);
    shots.push({ name, blob, url });
    ghosts[i] = url;
    $('shoot').disabled = false;
    render();
  }, 'image/jpeg', 0.92);
}

async function save() {
  const files = shots.map(s => new File([s.blob], s.name, { type: 'image/jpeg' }));
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') alert(e.message); }
    return;
  }
  // fallback (PC/navegador sem share): baixa uma por uma
  for (const s of shots) Object.assign(document.createElement('a'), { href: s.url, download: s.name }).click();
}

function reset(keepName) {
  shots = [];  // URLs continuam vivas porque viram guia do próximo carrinho
  if (!keepName) $('car').value = '';
  render();
}

$('shoot').onclick = shoot;
$('back').onclick = () => { shots.pop(); render(); };
$('ghostBtn').onclick = () => { ghostOn = !ghostOn; $('ghostBtn').textContent = 'Guia: ' + (ghostOn ? 'on' : 'off'); render(); };
$('save').onclick = save;
$('redo').onclick = () => reset(true);
$('next').onclick = () => { reset(false); $('car').focus(); };

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
startCamera();
render();
