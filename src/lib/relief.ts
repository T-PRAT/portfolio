/**
 * Relief en hachures du fond de l'accueil, à la manière des cartes anciennes :
 * de petits traits dans le sens de la pente, posés en rangées le long des courbes de niveau d'un relief fictif.
 * Calculé à la construction du site, servi par src/pages/relief.json.ts et dessiné dans le navigateur par src/lib/relief-canvas.ts.
 * Pour changer le dessin : RIDGES pour le relief, les réglages juste en dessous pour les traits.
 */

export const RELIEF_WIDTH = 720
export const RELIEF_HEIGHT = 450

/** Crêtes du relief : x et y en fraction du cadre, longueur et largeur en fraction de la hauteur, angle en radians, hauteur relative */
const RIDGES: [x: number, y: number, length: number, width: number, angle: number, height: number][] = [
	[0.8, 0.48, 0.3, 0.085, -0.62, 1],
	[0.7, 0.19, 0.16, 0.06, 0.5, 0.62],
	[0.93, 0.8, 0.2, 0.07, 0.45, 0.7],
	[0.6, 0.86, 0.16, 0.06, -0.3, 0.5],
	[0.97, 0.13, 0.16, 0.06, -0.9, 0.55],
]

/** Écart d'altitude entre deux rangées de traits : plus il est petit, plus les rangées sont serrées */
const STEP = 0.07
/** Distance visée entre deux traits d'une même rangée, en unités du dessin */
const SPACING = 3.3
/** Part de l'espace entre deux rangées qu'un trait occupe */
const FILL = 0.6
/** Longueur maximale d'un trait */
const MAX_LENGTH = 6
/** Longueur minimale d'un trait, atteinte sur les replats */
const MIN_LENGTH = 1.5
/** Écart entre deux rangées à partir duquel la pente est jugée douce : le trait y est le plus léger, et il raccourcit au-delà */
const GENTLE = 10.5
/** Opacité des traits, de la pente douce à la pente raide. L'écart reste faible pour qu'une rangée ne paraisse jamais interrompue. */
const OPACITY = [0.62, 0.8, 1]

/** Maille de calcul des courbes de niveau, en unités du dessin */
const CELL = 4
const FIRST_LEVEL = 0.12
const TOP_LEVEL = 1.1
/** Rien n'est tracé à gauche de cette limite : la zone est masquée derrière le texte */
const LEFT_LIMIT = RELIEF_WIDTH * 0.2

/** Altitude en un point du dessin */
function altitude(px: number, py: number): number {
	const x = px / RELIEF_WIDTH
	const y = py / RELIEF_HEIGHT
	let value = 0
	for (const [cx, cy, length, width, angle, height] of RIDGES) {
		const dx = ((x - cx) * RELIEF_WIDTH) / RELIEF_HEIGHT
		const dy = y - cy
		const along = dx * Math.cos(angle) + dy * Math.sin(angle)
		const across = -dx * Math.sin(angle) + dy * Math.cos(angle)
		value += height * Math.exp(-(along * along) / (2 * length * length) - (across * across) / (2 * width * width))
	}
	// Légères ondulations pour casser la régularité
	return value + 0.05 * Math.sin(x * 11 + 1.3) * Math.cos(y * 9 + 0.4) + 0.03 * Math.sin((x * 1.7 + y) * 17)
}

type Point = [x: number, y: number]

/** Courbes de niveau d'une altitude donnée, en lignes continues (marching squares, puis segments reliés bout à bout) */
function contours(level: number): Point[][] {
	const cols = RELIEF_WIDTH / CELL
	const rows = Math.ceil(RELIEF_HEIGHT / CELL)
	// Chaque point d'une courbe est posé sur une arête de la grille : la clé de l'arête sert à relier les segments
	const horizontal = (i: number, j: number) => (j * (cols + 1) + i) * 2
	const vertical = (i: number, j: number) => (j * (cols + 1) + i) * 2 + 1
	const position = new Map<number, Point>()
	const segments: [number, number][] = []
	const links = new Map<number, number[]>()

	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			const x = i * CELL
			const y = j * CELL
			if (x + CELL < LEFT_LIMIT) continue
			const a = altitude(x, y)
			const b = altitude(x + CELL, y)
			const c = altitude(x + CELL, y + CELL)
			const e = altitude(x, y + CELL)
			const shape = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (e > level ? 1 : 0)
			if (shape === 0 || shape === 15) continue
			const cross = (from: number, to: number) => (level - from) / (to - from)
			const top = () => (position.set(horizontal(i, j), [x + CELL * cross(a, b), y]), horizontal(i, j))
			const bottom = () => (position.set(horizontal(i, j + 1), [x + CELL * cross(e, c), y + CELL]), horizontal(i, j + 1))
			const left = () => (position.set(vertical(i, j), [x, y + CELL * cross(a, e)]), vertical(i, j))
			const right = () => (position.set(vertical(i + 1, j), [x + CELL, y + CELL * cross(b, c)]), vertical(i + 1, j))
			const add = (from: number, to: number) => {
				const index = segments.push([from, to]) - 1
				for (const key of [from, to]) links.set(key, [...(links.get(key) ?? []), index])
			}
			// prettier-ignore
			switch (shape) {
				case 1: case 14: add(left(), bottom()); break
				case 2: case 13: add(bottom(), right()); break
				case 3: case 12: add(left(), right()); break
				case 4: case 11: add(top(), right()); break
				case 6: case 9: add(top(), bottom()); break
				case 7: case 8: add(left(), top()); break
				case 5: add(left(), top()); add(bottom(), right()); break
				case 10: add(top(), right()); add(left(), bottom()); break
			}
		}
	}

	const used = new Set<number>()
	const walk = (key: number): number[] => {
		const keys: number[] = []
		for (;;) {
			const next = links.get(key)?.find(candidate => !used.has(candidate))
			if (next === undefined) return keys
			used.add(next)
			const [from, to] = segments[next]
			key = from === key ? to : from
			keys.push(key)
		}
	}
	const lines: Point[][] = []
	for (let s = 0; s < segments.length; s++) {
		if (used.has(s)) continue
		used.add(s)
		const [from, to] = segments[s]
		const forward = walk(to)
		const backward = forward[forward.length - 1] === from ? [] : walk(from)
		lines.push([...backward.reverse(), from, to, ...forward].map(key => position.get(key)!))
	}
	return lines
}

/** Tirage pseudo-aléatoire reproductible : le dessin est identique à chaque construction du site */
function random(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

/** Écart de longueur entre deux traits voisins : chaque trait mesure entre 1 - VARIATION et 1 + VARIATION fois sa longueur de base */
const VARIATION = 0.28

let cache: string | undefined

/**
 * Traits du relief, au format lu par src/lib/relief-canvas.ts.
 * s : pour chaque trait, cinq entiers à la suite — départ x et y, puis déplacement x et y (en dixièmes d'unité du dessin), puis teinte (0 à 2).
 */
export function reliefData(): string {
	if (cache) return cache
	const strokes: number[] = []
	const chance = random(7)

	for (let level = FIRST_LEVEL; level < TOP_LEVEL; level += STEP) {
		for (const line of contours(level)) {
			// Les traits sont répartis à intervalle égal sur toute la longueur de la courbe : une rangée n'a ni trou ni raccord visible
			let total = 0
			for (let i = 1; i < line.length; i++) total += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
			const count = Math.round(total / SPACING)
			if (count < 3) continue
			const spacing = total / count
			let rest = spacing / 2
			for (let i = 1; i < line.length; i++) {
				const [ax, ay] = line[i - 1]
				const [bx, by] = line[i]
				const length = Math.hypot(bx - ax, by - ay)
				while (rest < length) {
					const px = ax + ((bx - ax) * rest) / length
					const py = ay + ((by - ay) * rest) / length
					rest += spacing
					const gx = (altitude(px + 1, py) - altitude(px - 1, py)) / 2
					const gy = (altitude(px, py + 1) - altitude(px, py - 1)) / 2
					const slope = Math.hypot(gx, gy)
					if (slope < 1e-6) continue
					// Distance jusqu'à la rangée suivante : petite sur une pente raide
					const gap = STEP / slope
					// Sur un replat (crête, col), la pente change de sens d'un trait à l'autre : de longs traits partiraient en étoile.
					// Ils raccourcissent donc jusqu'à de simples tirets, et la rangée reste continue.
					const flatness = gap > GENTLE ? (GENTLE / gap) ** 1.8 : 1
					const base = Math.max(MIN_LENGTH, Math.min(gap * FILL, MAX_LENGTH) * flatness)
					const reach = base * (1 - VARIATION + chance() * 2 * VARIATION)
					const steepness = 1 - Math.min(gap, GENTLE) / GENTLE
					const tone = steepness > 0.62 ? 2 : steepness > 0.38 ? 1 : 0
					// Le trait part de la courbe et descend la pente
					strokes.push(Math.round(px * 10), Math.round(py * 10), Math.round((-gx / slope) * reach * 10), Math.round((-gy / slope) * reach * 10), tone)
				}
				rest -= length
			}
		}
	}

	cache = JSON.stringify({ w: RELIEF_WIDTH, h: RELIEF_HEIGHT, o: OPACITY, s: strokes })
	return cache
}

/** Empreinte du dessin, ajoutée à l'adresse du fichier : le navigateur le recharge dès que le dessin change */
export function reliefVersion(): string {
	let hash = 0
	for (const char of reliefData()) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
	return (hash >>> 0).toString(36)
}
