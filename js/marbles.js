// The marble collection. mass, grip, bounce and drag change how each one runs.
// art: how the skin is painted (see look.js). how: the plain-words way to win it.
const m = (id, name, art, how, about, p = {}) => [id, { id, name, art, how, about, mass: 1, grip: .6, bounce: .25, drag: .17, ...p }];
export const MARBLES = Object.fromEntries([
  m('ramune', 'Ramune glass', { kind: 'glass', a: '#7fd0d8' }, 'Yours from the start', 'The stopper from a bottle of soda.'),
  m('beech', 'Beech wood', { kind: 'wood', a: '#d9a566' }, 'Yours from the start', 'Light and quiet. Slows down early.', { mass: .55, bounce: .3, drag: .2 }),
  m('cateye', 'Cat\'s eye', { kind: 'cateye', a: '#f2c230', b: '#2b72c4' }, 'Finish stage 2', 'A twist of colour inside clear glass.', { drag: .165 }),
  m('steel', 'Ball bearing', { kind: 'metal', a: '#c9ced4' }, 'Finish stage 4', 'Heavy. Shoves the others aside.', { mass: 3.1, bounce: .15, drag: .15, grip: .5 }),
  m('rubber', 'Bouncy ball', { kind: 'swirl', a: '#f0587a', b: '#fff2d8', rough: .7 }, 'Finish stage 6', 'Hops at every bump.', { mass: .8, bounce: .72, grip: .95, drag: .18 }),
  m('melon', 'Watermelon', { kind: 'melon', a: '#2f7d3b', b: '#16421f' }, 'Finish stage 8', 'A summer marble.', { mass: 1.2, drag: .165 }),
  m('temari', 'Temari', { kind: 'temari', a: '#d8353f', b: '#ffd45c' }, 'Finish stage 10', 'Wound with silk thread, so it grips.', { mass: .7, grip: .9, drag: .185 }),
  m('koi', 'Koi', { kind: 'koi', a: '#fbf7ef', b: '#ea5426' }, 'Finish stage 12', 'White porcelain with orange patches.', { mass: 1.3, drag: .16 }),
  m('daruma', 'Daruma', { kind: 'daruma', a: '#c9252d', b: '#fff6e6' }, 'Finish stage 14', 'Falls down seven times, rolls on eight.', { mass: 1.5, drag: .16 }),
  m('gold', 'Gold leaf', { kind: 'metal', a: '#f0b93c' }, 'Finish the first 16 stages', 'Heavy, smooth and very proud.', { mass: 2.6, drag: .14, grip: .55 }),
  m('ladybird', 'Ladybird', { kind: 'spots', a: '#d8262e', b: '#1d1b1b' }, 'Win a marble race', 'Small spots, big ambitions.', { drag: .16 }),
  m('soccer', 'Football', { kind: 'spots', a: '#f6f6f2', b: '#23262b' }, 'Win three marble races', 'Light and lively.', { mass: .6, bounce: .55, drag: .175 }),
  m('galaxy', 'Night sky', { kind: 'galaxy', a: '#17163f', b: '#b07be8' }, 'Win on every lap course', 'The one with stars in it.', { mass: 1.4, drag: .15 }),
  m('onigiri', 'Rice ball', { kind: 'onigiri', a: '#fbfaf4', b: '#1f2a22' }, 'Build a free-play run with 10 parts that reaches a goal', 'Do not eat before racing.', { mass: .9, grip: .85, drag: .18 }),
  m('moon', 'Full moon', { kind: 'moon', a: '#e9dfba', b: '#b9ab7e' }, 'Get five marbles home in one free-play run', 'Slow to start, hard to stop.', { mass: 2, drag: .155 }),
  m('candy', 'Konpeito candy', { kind: 'swirl', a: '#8fd3b6', b: '#f8b9cf', rough: .35 }, 'Earn 40 stars', 'Sweet, bright and a bit slippery.', { grip: .35, drag: .15 }),
  m('sakura', 'Cherry blossom', { kind: 'petals', a: '#f7c6d3', b: '#fde8ee' }, 'Finish stage 18', 'Smells of April.', { mass: .85, drag: .165 }),
  m('bubble', 'Soap bubble', { kind: 'bubble', a: '#8fd0f5' }, 'Finish stage 20', 'Hardly weighs a thing. Pushed about by everyone.', { mass: .4, bounce: .45, drag: .175, grip: .5 }),
  m('jade', 'Jade', { kind: 'stone', a: '#4fa37c', b: '#22684b' }, 'Finish stage 22', 'Cool, green and steady.', { mass: 1.9, drag: .155 }),
  m('kintsugi', 'Kintsugi', { kind: 'cracks', a: '#23456b', b: '#e8b84a' }, 'Finish stage 24', 'Broken once, mended with gold.', { mass: 1.6, drag: .15, bounce: .2 }),
  m('tigereye', 'Tiger\'s eye', { kind: 'stone', a: '#8a4f1c', b: '#e6a53a' }, 'Win ten marble races', 'Striped, sharp and hard to pass.', { mass: 2.2, drag: .15, grip: .7 }),
  m('disco', 'Mirror ball', { kind: 'tiles', a: '#dfe7ef', b: '#59626e', rough: .15, metal: .55 }, 'Use 20 kinds of part in a free-play run that reaches a goal', 'Brings the party.', { mass: 1.1, bounce: .4, drag: .155 }),
  m('lava', 'Lava rock', { kind: 'cracks', a: '#2b2323', b: '#ff7a2a', glow: 1, rough: .85 }, 'Earn 60 stars', 'Rough, so it grips. Still warm.', { mass: 1.7, grip: .95, drag: .165 }),
  m('wagashi', 'Tea sweet', { kind: 'swirl', a: '#c8dba0', b: '#f3a9a0', rough: .75 }, 'Win a race with 8 marbles', 'Soft, so it hardly bounces.', { mass: 1.2, bounce: .12, drag: .155 }),
]);
export const MARBLE_IDS = Object.keys(MARBLES);
