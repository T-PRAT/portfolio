/**
 * Dessin animé du relief en hachures derrière l'accueil (les traits sont calculés par src/lib/relief.ts).
 * - Au repos : une lumière douce traverse lentement le relief.
 * - Au survol : les traits proches de la souris s'inclinent et s'écartent un peu, puis reviennent en place.
 * Rien ne tourne quand l'accueil est hors de l'écran ou l'onglet caché. Avec « réduire les animations », le dessin reste fixe.
 */

interface Data {
	w: number
	h: number
	/** Opacité de chaque teinte */
	o: number[]
	/** Cinq entiers par trait : départ x, y et déplacement x, y en dixièmes d'unité, puis teinte */
	s: number[]
}

/** Rayon d'influence de la souris, en pixels */
const RADIUS = 160
/** Inclinaison maximale d'un trait sous la souris, en radians (environ 30°) */
const MAX_TILT = 0.22
/** Écart maximal d'un trait poussé par la souris, en pixels */
const MAX_PUSH = 5
/** Vitesse à laquelle un trait rejoint sa position voulue (0 à 1) : faible = mouvement plus lent et plus souple */
const EASE = 0.09
/** Lumière qui traverse le relief : durée d'un aller, en secondes, et renfort d'opacité au centre */
const LIGHT_PERIOD = 22
const LIGHT_BOOST = 0.55
/** Nombre de paliers d'opacité : les traits d'un même palier sont dessinés d'un seul coup */
const LEVELS = 10

export async function startRelief(canvas: HTMLCanvasElement, area: HTMLElement, url: string) {
	const context = canvas.getContext('2d')
	if (!context) return
	const response = await fetch(url)
	if (!response.ok) return
	const data: Data = await response.json()

	const count = data.s.length / 5
	// Position de départ, direction et longueur de chaque trait, en unités du dessin
	const x0 = new Float32Array(count)
	const y0 = new Float32Array(count)
	const angle = new Float32Array(count)
	const length = new Float32Array(count)
	const alpha = new Float32Array(count)
	// État animé : inclinaison et poussée actuelles
	const tilt = new Float32Array(count)
	const pushX = new Float32Array(count)
	const pushY = new Float32Array(count)
	for (let i = 0; i < count; i++) {
		const k = i * 5
		x0[i] = data.s[k] / 10
		y0[i] = data.s[k + 1] / 10
		const dx = data.s[k + 2] / 10
		const dy = data.s[k + 3] / 10
		angle[i] = Math.atan2(dy, dx)
		length[i] = Math.hypot(dx, dy)
		alpha[i] = data.o[data.s[k + 4]]
	}

	const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
	const canHover = window.matchMedia('(hover: hover) and (pointer: fine)')

	// Placement du dessin dans le cadre : il le couvre entièrement, calé à droite et centré en hauteur
	let width = 0
	let height = 0
	let scale = 1
	let offsetX = 0
	let offsetY = 0
	let ratio = 1
	const resize = () => {
		width = area.offsetWidth
		height = area.offsetHeight
		ratio = Math.min(window.devicePixelRatio || 1, 2)
		canvas.width = Math.round(width * ratio)
		canvas.height = Math.round(height * ratio)
		scale = Math.max(width / data.w, height / data.h)
		offsetX = width - data.w * scale
		offsetY = (height - data.h * scale) / 2
		draw(performance.now())
	}

	// Couleur et opacité des traits : lues dans le CSS (.relief-canvas), elles suivent le thème clair ou sombre
	let color = '128 128 128'
	let strength = 0.2
	const readColor = () => {
		const style = getComputedStyle(canvas)
		const match = style.color.match(/[\d.]+/g)
		if (match) color = match.slice(0, 3).join(' ')
		strength = parseFloat(style.getPropertyValue('--relief-alpha')) || 0.2
	}

	// Souris, en pixels du cadre
	const mouse = { x: 0, y: 0, active: false }
	let moving = false

	const update = () => {
		moving = false
		const reach = RADIUS / scale
		const reachSquared = reach * reach
		const mx = (mouse.x - offsetX) / scale
		const my = (mouse.y - offsetY) / scale
		for (let i = 0; i < count; i++) {
			let targetTilt = 0
			let targetX = 0
			let targetY = 0
			if (mouse.active) {
				// Milieu du trait
				const cx = x0[i] + (Math.cos(angle[i]) * length[i]) / 2
				const cy = y0[i] + (Math.sin(angle[i]) * length[i]) / 2
				const ax = cx - mx
				const ay = cy - my
				const distanceSquared = ax * ax + ay * ay
				if (distanceSquared < reachSquared) {
					const distance = Math.sqrt(distanceSquared) || 1
					const force = (1 - distance / reach) ** 2
					// Le trait s'incline pour s'écarter de la souris, comme une herbe qu'on frôle
					const side = Math.cos(angle[i]) * ay - Math.sin(angle[i]) * ax
					targetTilt = Math.sign(side) * force * MAX_TILT
					targetX = (ax / distance) * force * MAX_PUSH
					targetY = (ay / distance) * force * MAX_PUSH
				}
			}
			const dTilt = targetTilt - tilt[i]
			const dX = targetX - pushX[i]
			const dY = targetY - pushY[i]
			if (Math.abs(dTilt) > 0.002 || Math.abs(dX) > 0.02 || Math.abs(dY) > 0.02) {
				tilt[i] += dTilt * EASE
				pushX[i] += dX * EASE
				pushY[i] += dY * EASE
				moving = true
			} else {
				tilt[i] = targetTilt
				pushX[i] = targetX
				pushY[i] = targetY
			}
		}
	}

	const paths = Array.from({ length: LEVELS }, () => new Path2D())
	const draw = (now: number) => {
		context.setTransform(ratio, 0, 0, ratio, 0, 0)
		context.clearRect(0, 0, width, height)
		context.lineWidth = Math.min(1.2, Math.max(0.8, scale * 0.5))
		context.lineCap = 'round'
		for (let level = 0; level < LEVELS; level++) paths[level] = new Path2D()

		// Centre de la lumière qui va et vient en diagonale, en unités du dessin
		const still = calm.matches
		const phase = still ? 0 : (Math.sin((now / 1000 / LIGHT_PERIOD) * Math.PI) + 1) / 2
		const lightX = data.w * (0.55 + 0.4 * phase)
		const lightY = data.h * (0.85 - 0.6 * phase)
		const spread = 2 * (data.w * 0.16) ** 2

		for (let i = 0; i < count; i++) {
			const a = angle[i] + tilt[i]
			const sx = x0[i] * scale + offsetX + pushX[i] * scale
			const sy = y0[i] * scale + offsetY + pushY[i] * scale
			const ex = sx + Math.cos(a) * length[i] * scale
			const ey = sy + Math.sin(a) * length[i] * scale
			let opacity = alpha[i]
			if (!still) {
				const lx = x0[i] - lightX
				const ly = y0[i] - lightY
				opacity *= 1 + LIGHT_BOOST * Math.exp(-(lx * lx + ly * ly) / spread)
			}
			// Un trait qui bouge s'éclaircit un peu
			opacity *= 1 + Math.abs(tilt[i]) * 1.2
			const level = Math.min(LEVELS - 1, Math.floor((opacity / (1 + LIGHT_BOOST)) * LEVELS))
			paths[level].moveTo(sx, sy)
			paths[level].lineTo(ex, ey)
		}
		for (let level = 0; level < LEVELS; level++) {
			context.strokeStyle = `rgb(${color} / ${(((level + 0.5) / LEVELS) * (1 + LIGHT_BOOST) * strength).toFixed(3)})`
			context.stroke(paths[level])
		}
	}

	// Boucle : 60 images par seconde quand des traits bougent, 20 quand seule la lumière avance
	let frame = 0
	let visible = true
	let last = 0
	const loop = (now: number) => {
		frame = 0
		if (!visible || document.hidden || calm.matches) return
		update()
		if (moving || now - last > 50) {
			draw(now)
			last = now
		}
		frame = requestAnimationFrame(loop)
	}
	const start = () => {
		if (!frame && !calm.matches) frame = requestAnimationFrame(loop)
	}

	readColor()
	resize()
	canvas.classList.add('is-ready')
	start()

	new ResizeObserver(resize).observe(area)
	new MutationObserver(() => {
		readColor()
		draw(performance.now())
	}).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
	new IntersectionObserver(([entry]) => {
		visible = entry.isIntersecting
		start()
	}).observe(area)
	document.addEventListener('visibilitychange', start)
	calm.addEventListener('change', () => {
		draw(performance.now())
		start()
	})

	// La souris est suivie sur tout l'accueil (le dessin est derrière le texte, il ne reçoit pas les événements)
	const host = area.closest<HTMLElement>('[data-hero]') ?? area
	host.addEventListener(
		'pointermove',
		event => {
			if (event.pointerType !== 'mouse' || !canHover.matches) return
			// Le dessin peut être légèrement agrandi par son propre mouvement : position ramenée dans son repère
			const box = canvas.getBoundingClientRect()
			const zoom = box.width / width || 1
			mouse.x = (event.clientX - box.left) / zoom
			mouse.y = (event.clientY - box.top) / zoom
			mouse.active = true
			start()
		},
		{ passive: true },
	)
	host.addEventListener('pointerleave', () => {
		mouse.active = false
		start()
	})
}
