// Edite aqui os ângulos: a ordem é a ordem das fotos.
// As 7 vistas da folha de referência (frente, 3/4, laterais, traseira, cima).
// [nome, dica, proporção da caixa-guia (largura/altura), largura da caixa em % da tela]
const ANGLES = [
  ['frente', 'Gire o prato até 0° (frente para a câmera)', 1.45, 60],
  ['34-frente', 'Gire o prato até 45°', 2.0, 78],
  ['lateral-dir', 'Gire o prato até 90°', 2.6, 86],
  ['34-traseira', 'Gire o prato até 135°', 2.0, 78],
  ['traseira', 'Gire o prato até 180°', 1.45, 60],
  ['lateral-esq', 'Gire o prato até 270°', 2.6, 86],
  ['cima', 'Frente para cima da tela e celular por cima, apontando para baixo', 0.45, 29],
];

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
  Object.assign($('box').style, { aspectRatio: ANGLES[i][2], width: ANGLES[i][3] + '%', display: ghostOn ? '' : 'none' });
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
