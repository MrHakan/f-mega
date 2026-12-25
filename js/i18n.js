// All on-screen text. English is the default; Japanese is picked from the browser language or the menu.
const en = {
  sub: 'Storm Duel', loading: 'Raising the flags…', play: 'Get ready', how: 'How to play', settings: 'Settings', mode: 'Race', track: 'Track', rival: 'Rival', back: 'Back', race: 'Start race',
  duel: 'Duel', two: '2 players', time: 'Time trial', pause: 'Paused', resume: 'Resume', retry: 'Restart', controls: 'Controls', quit: 'Quit race', next: 'Next track', again: 'Race again', menu: 'Setup', ok: 'Done',
  music: 'Music', sfx: 'Effects', quality: 'Graphics', calm: 'Reduce shake and flashes', cine: 'Cinematic camera and slow motion', shoveR: 'Tap right!', shoveL: 'Tap left!', broke: 'Broke through!', shoved: 'Shoved aside!', even: 'Dead even!', language: 'Language', qhigh: 'High', qbalanced: 'Balanced', qlight: 'Light', reload: 'The graphics setting applies after you reload the page.', engine: 'Graphics engine: {0}',
  gauge: 'Hit the gas when the needle turns yellow', gaugeTouch: 'Tap Wind when the needle turns yellow', lapOf: 'Lap {0}/{1}', kmh: 'km/h', wind: 'Wind', hull: 'Body', drift: 'Drift',
  tips: ['<b>Launch.</b> Hit the gas while the needle is in the yellow. Too early and the engine floods.', '<b>Wind.</b> Drift, or tuck in behind your rival, to fill the tank. Spend it on the straights.', '<b>Broadside.</b> Lunge sideways when you are level and put your rival into the rail. On a touch screen, double-tap a steering button.', '<b>Wheel lock.</b> Side by side, the cars can jam together. Tap toward your rival faster than they do to throw them into the rail.', '<b>Gaps.</b> Take the ramp too slowly and you land in the sea.', '<b>Lightning.</b> Dodge the strike, then drive over the spot it hit for a full tank.', '<b>Orange strip.</b> Repairs your car for as long as you stay on it.'],
  keyHead: ['', 'Solo', 'Player 1', 'Player 2', 'Gamepad'], keys: [['Gas / brake', 'W S or ↑ ↓', 'W S', '↑ ↓', 'RT / LT'], ['Steer', 'A D or ← →', 'A D', '← →', 'Left stick'], ['Wind boost', 'Space', 'F', 'L', 'X'], ['Drift', 'Shift', 'G', 'K', 'Y'], ['Broadside', 'Q E', 'Q E', 'I O', 'LB RB'], ['Pause', 'Esc', 'Esc', 'Esc', 'Start']],
  launch: ['Engine flooded', 'Good launch', 'Full sail!'], charge: 'Tank full', zap: 'Struck!', fall: 'Overboard!', wreck: 'Wrecked!', final: 'Final lap', lapN: 'Lap {0}', finish: 'Finish',
  you: 'You', p1: 'Player 1', p2: 'Player 2', wins: '{0} wins', record: 'New record', done: 'Finished', win: 'You win', lose: 'You lose', margin: '{0}, by {1} seconds.', best: 'Best race {0}, best lap {1}.', total: 'Total', yourBest: 'Your best: {0}.',
  stats: ['Speed', 'Thrust', 'Turning', 'Body'], left: 'Left', right: 'Right', prev: 'Previous car', nextC: 'Next car', place: ['st', 'nd'],
  crafts: { marti: ['Gull', 'All-rounder'], vatoz: ['Manta', 'Corner specialist'], kilic: ['Swordfish', 'Fastest in a line'], yengec: ['Crab', 'Heavy and stubborn'] },
  tracks: { fener: ['Lantern Bay', 'Calm', 'Wide bends in the morning sun. The best place to learn the lines.'], burun: ['Gale Cape', 'Rough', 'Lightning strikes and a wind that hits side-on. The high bridge has no rails.'], kutup: ['Aurora Reach', 'Expert', 'Ice, a corkscrew and two gaps. At one point the road rolls right over.'], derin: ['Undertow', 'Expert', 'A night race that dives under the sea, into a long glass tunnel with whales overhead.'] },
  chat: 'Pilot cut-ins and chatter', inkLook: 'Comic ink look',
  sfxw: { lock: 'KRANG!', smash: 'KRAKK!', boost: 'VWOOM!', land: 'THUNK!', rail: 'SKREEK!', splash: 'SPLOSH!', crack: 'KRSSH!', wreck: 'KABLAM!', zap: 'ZZRAK!' },
  pilots: { marti: ['Mira Halden', 'Flew the mail between lighthouses.'], vatoz: ['Idris Vale', 'Free diver. Talks less than the sea.'], kilic: ['Lorcan Vey', 'Fencing champion. Will mention it.'], yengec: ['Nana Bruk', 'Fifty years of trawlers, no brakes.'] },
  lines: {
    marti: { start: ['Good wind today!', 'Mail plane, clear for take-off!'], pass: ['Coming through!', 'Wave as I go by!'], clash: ['Hold on, little gull!', 'Not this time!'], win: ['And we are flying!', 'Special delivery!'], lose: ['Ow! My paint!', 'That was rude!'], fall: ['Too low, too low!'], final: ['One more lap. Breathe.'], first: ['Home before the rain.'], last: ['The next tide is mine.'] },
    vatoz: { start: ['Quiet now.', 'Deep breath.'], pass: ['You were loud.', 'Drift behind.'], clash: ['Breathe. Push.', 'Hold.'], win: ['Down you go.', 'Pressure wins.'], lose: ['...Deep water.', 'Hm.'], fall: ['Wrong dive.'], final: ['The sea is listening.'], first: ['Silence again.'], last: ['I ran out of air.'] },
    kilic: { start: ['Do try to keep up.', 'Swords up, everyone.'], pass: ['Mind the point!', 'After me. Always.'], clash: ['En garde!', 'Have at you!'], win: ['Touché.', 'A textbook thrust.'], lose: ['My fin! Barbarian!', 'Foul! Foul, I say!'], fall: ['This is undignified!'], final: ['The last act, then.'], first: ['Was there a second car?'], last: ['I demand a rematch.'] },
    yengec: { start: ['Engine is warm. So is the soup.', 'Buckle up, child.'], pass: ['Out of Nana\'s way!', 'Beep beep, dear.'], clash: ['You push like a shrimp!', 'Come here, you!'], win: ['Sit down, child.', 'Ha! Like cracking shells.'], lose: ['Oof! My hip!', 'You will pay for that!'], fall: ['Fetch me a rope!'], final: ['Now I am awake.'], first: ['Soup is on the winner.'], last: ['Fifty years. Never seen that.'] },
  },
  levels: { cirak: 'Deckhand', kaptan: 'Skipper', reis: 'Admiral' },
  unsupported: 'This browser has neither WebGPU nor WebGL2. Try a current Chrome, Edge, Firefox or Safari.', failed: 'The graphics engine could not start: {0}',
};
const ja = {
  sub: '嵐の一騎打ち', loading: '旗を揚げています…', play: 'レースへ', how: '遊び方', settings: '設定', mode: 'レース', track: 'コース', rival: 'ライバル', back: '戻る', race: 'レース開始',
  duel: '一騎打ち', two: '2人対戦', time: 'タイムアタック', pause: '一時停止', resume: '続ける', retry: 'やり直す', controls: '操作方法', quit: 'レースをやめる', next: '次のコース', again: 'もう一度', menu: '準備画面', ok: '閉じる',
  music: '音楽', sfx: '効果音', quality: '画質', calm: '揺れと光を抑える', cine: 'シネマカメラとスロー演出', shoveR: '右を連打！', shoveL: '左を連打！', broke: '押し切った！', shoved: '弾かれた！', even: '互角！', language: '言語', qhigh: '高', qbalanced: '標準', qlight: '軽い', reload: '画質の変更はページを再読み込みすると反映されます。', engine: '描画エンジン: {0}',
  gauge: '針が黄色に入ったらアクセル', gaugeTouch: '針が黄色に入ったら「風」をタップ', lapOf: '{0}/{1}周', kmh: 'km/h', wind: '風', hull: '車体', drift: 'ドリフト',
  tips: ['<b>スタート。</b>針が黄色の間にアクセル。早すぎるとエンジンが止まる。', '<b>風。</b>ドリフトするか相手の真後ろにつくとたまる。直線で使おう。', '<b>体当たり。</b>横に並んだら真横に飛び、相手を壁に押しつけろ。タッチ操作では左右ボタンを2回タップ。', '<b>押し合い。</b>並走中に車が噛み合うことがある。相手側のキーを相手より速く連打して壁に弾き飛ばせ。', '<b>切れ目。</b>遅いままジャンプ台に入ると海に落ちる。', '<b>雷。</b>落雷をよけ、落ちた場所を通ると風が満タンになる。', '<b>オレンジの帯。</b>上を走っている間、車体が直る。'],
  keyHead: ['', '1人', 'プレイヤー1', 'プレイヤー2', 'ゲームパッド'], keys: [['アクセル / ブレーキ', 'W S・↑ ↓', 'W S', '↑ ↓', 'RT / LT'], ['舵', 'A D・← →', 'A D', '← →', '左スティック'], ['風ブースト', 'Space', 'F', 'L', 'X'], ['ドリフト', 'Shift', 'G', 'K', 'Y'], ['体当たり', 'Q E', 'Q E', 'I O', 'LB RB'], ['一時停止', 'Esc', 'Esc', 'Esc', 'Start']],
  launch: ['エンスト', '好スタート', '全速前進！'], charge: '風 満タン', zap: '落雷！', fall: '海に転落！', wreck: '大破！', final: '最終周', lapN: '{0}周目', finish: 'ゴール',
  you: 'あなた', p1: 'プレイヤー1', p2: 'プレイヤー2', wins: '{0}の勝ち', record: '新記録', done: '完走', win: '勝利', lose: '敗北', margin: '{0}、{1}秒差。', best: '最速レース {0}、最速ラップ {1}。', total: '合計', yourBest: '自己ベスト {0}。',
  stats: ['速さ', '加速', '旋回', '車体'], left: '左', right: '右', prev: '前の車', nextC: '次の車', place: ['位', '位'],
  crafts: { marti: ['カモメ', '万能型'], vatoz: ['マンタ', 'コーナーの達人'], kilic: ['メカジキ', '直線最速'], yengec: ['カニ', '重くて頑固'] },
  tracks: { fener: ['灯台湾', '初級', '朝日の中のゆるいカーブ。ライン取りを覚えるならここ。'], burun: ['疾風岬', '中級', '雷が落ち、横風が吹きつける。高い橋には壁がない。'], kutup: ['極光海路', '上級', '氷、きりもみ、切れ目が二つ。途中で道が一回転する。'], derin: ['海底回廊', '上級', '夜の海へ潜るコース。長いガラスのトンネルの外をクジラが泳ぐ。'] },
  chat: 'パイロットのカットインとセリフ', inkLook: 'コミック風の描線',
  sfxw: { lock: 'ガキィン！', smash: 'バキャッ！', boost: 'ブォン！', land: 'ズシャッ！', rail: 'ギャリッ！', splash: 'ザブン！', crack: 'ピシィッ！', wreck: 'ドガシャ！', zap: 'ビシャッ！' },
  pilots: { marti: ['ミラ・ハルデン', '灯台から灯台へ郵便を運んだ飛行士。'], vatoz: ['イドリス・ヴェイル', '素潜りの達人。海より無口。'], kilic: ['ロルカン・ヴェイ', 'フェンシング王者。必ず自慢する。'], yengec: ['ナナ・ブルク', '漁船で五十年。ブレーキは知らない。'] },
  lines: {
    marti: { start: ['いい風ね！', '郵便機、発進！'], pass: ['お先に！', '手を振ってね！'], clash: ['がんばって、カモメちゃん！', '今度は負けない！'], win: ['さあ、飛ぶよ！', '速達です！'], lose: ['塗装がー！', 'ひどい！'], fall: ['低すぎる、低すぎる！'], final: ['あと一周。深呼吸。'], first: ['雨の前に帰れたわ。'], last: ['次の潮は私のもの。'] },
    vatoz: { start: ['静かに。', '深く吸え。'], pass: ['うるさかったな。', '後ろで漂え。'], clash: ['吸って、押す。', '耐えろ。'], win: ['沈め。', '水圧の勝ちだ。'], lose: ['…深いな。', 'ふむ。'], fall: ['潜る場所を間違えた。'], final: ['海が聞いている。'], first: ['また静かになった。'], last: ['息が切れた。'] },
    kilic: { start: ['ついて来られるかな。', '諸君、剣を構えよ。'], pass: ['切っ先に注意！', '常に私が先だ。'], clash: ['いざ、勝負！', '受けてみよ！'], win: ['一本。', '教科書どおりの突きだ。'], lose: ['私のヒレが！野蛮人め！', '反則だ！反則！'], fall: ['なんと無様な！'], final: ['では、最終幕だ。'], first: ['二台目などいたかね？'], last: ['再戦を要求する。'] },
    yengec: { start: ['エンジンもスープも温まったよ。', 'つかまってな。'], pass: ['ナナ様のお通りだ！', 'はいはい、どいた。'], clash: ['エビみたいな力だね！', 'こっちへおいで！'], win: ['座ってな、坊や。', '殻割りより楽だね！'], lose: ['いたた、腰が！', '高くつくよ！'], fall: ['縄を持っといで！'], final: ['やっと目が覚めた。'], first: ['スープは勝者のおごりだよ。'], last: ['五十年で初めて見たよ。'] },
  },
  levels: { cirak: '見習い', kaptan: '船長', reis: '提督' },
  unsupported: 'このブラウザはWebGPUにもWebGL2にも対応していません。最新のChrome、Edge、Firefox、Safariをお試しください。', failed: '描画エンジンを起動できませんでした: {0}',
};
export const LANGS = { en, ja }, NAMES = { en: 'English', ja: '日本語' };
let cur = 'en';
export const lang = () => cur;
export function setLang(l) { cur = LANGS[l] ? l : 'en'; document.documentElement.lang = cur; for (const e of document.querySelectorAll('[data-i]')) e.textContent = t(e.dataset.i); for (const e of document.querySelectorAll('[data-al]')) e.setAttribute('aria-label', t(e.dataset.al)); }
export function t(k, ...a) { const v = k.split('.').reduce((o, p) => o?.[p], LANGS[cur]) ?? k; return typeof v === 'string' ? v.replace(/\{(\d)\}/g, (_, i) => a[i]) : v; }
