import './title-scene.css';
import caveUrl from '../art/title/cave.webp';
import trunkLeftUrl from '../art/title/trunk-left.webp';
import trunkRightUrl from '../art/title/trunk-right.webp';

const SPORES = 14;

/** The cave behind the title and the screens opened from it. `#app[data-behind='title']` shows it. */
export function createTitleScene(root: HTMLElement): void {
  const scene = document.createElement('div');
  scene.id = 'title-scene';
  scene.setAttribute('aria-hidden', 'true');
  const pictures = [['title-cave', caveUrl], ['title-trunk left', trunkLeftUrl], ['title-trunk right', trunkRightUrl]].map(([className = '', src = '']) => {
    const picture = new Image();
    picture.className = className;
    picture.src = src;
    return picture;
  });
  const spores = document.createElement('div');
  spores.className = 'title-spores';
  for (let i = 0; i < SPORES; i++) {
    const spore = document.createElement('i');
    spore.style.cssText = `left:${(i * 61.8 + 7) % 100}%;top:${(i * 38.2 + 20) % 90}%;--size:${2 + (i % 3)}px;--wander:${((i * 37) % 60) - 30}px;animation-delay:${-i * 2.3}s;animation-duration:${18 + (i % 5) * 4}s`;
    spores.append(spore);
  }
  scene.append(...pictures, spores);
  root.append(scene);
  void Promise.allSettled(pictures.map((picture) => picture.decode())).then(() => scene.classList.add('painted'));
}
