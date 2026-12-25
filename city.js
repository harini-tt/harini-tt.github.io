(() => {
    const root = document.documentElement;
    const overCity = (e) => e.target.matches?.('html, body, .container, main, .intro, .lists');
    let onSwitch = () => {};
    let tap = null;

    addEventListener('mousedown', (e) => {
        if (e.detail > 1 && overCity(e)) e.preventDefault();
    });
    addEventListener('pointerup', (e) => {
        const allowed = e.pointerType === 'mouse' ? overCity(e) : !e.target.closest?.('a, button');
        if (!e.isPrimary || e.button !== 0 || !allowed) { tap = null; return; }
        const now = { x: e.clientX, y: e.clientY, at: e.timeStamp };
        const twice = tap && now.at - tap.at < 400 && Math.hypot(now.x - tap.x, now.y - tap.y) < 30;
        tap = twice ? null : now;
        if (!twice) return;
        const light = root.classList.toggle('light');
        try { localStorage.setItem('theme', light ? 'light' : 'dark'); } catch {}
        onSwitch();
    });

    const canvas = document.createElement('canvas');
    canvas.className = 'city';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { antialias: true });
    if (!gl) return;
    document.body.prepend(canvas);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const HAZE = [0.205, 0.125, 0.16];
    const DAY_HAZE = [1, 0.941, 0.965];

    const VERT = `#version 300 es
    in vec3 pos; in vec2 uv; in vec3 info;
    uniform float roll, aspect, shift, travel; uniform vec2 look;
    out vec2 vUv; out vec3 vInfo; out float vDist, vAhead;
    void main() {
        float c = cos(roll), s = sin(roll);
        vec3 p = vec3(c * pos.x - s * pos.y, s * pos.x + c * pos.y, pos.z + travel);
        p.xy += look * 1.2;
        vUv = uv; vInfo = info; vDist = length(p); vAhead = -p.z;
        float f = 1.55, n = .5, r = 140.;
        gl_Position = vec4(p.x * f / aspect - p.z * shift, p.y * f, (-(r + n) * p.z - 2. * r * n) / (r - n), -p.z);
    }`;

    const FRAG = `#version 300 es
    precision highp float;
    in vec2 vUv; in vec3 vInfo; in float vDist, vAhead;
    uniform float time, day; uniform vec3 haze;
    out vec4 color;
    float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * .1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    void main() {
        if (hash(gl_FragCoord.xy) > smoothstep(1.8, 3., vAhead)) discard;
        float seed = vInfo.x, high = vInfo.y, face = vInfo.z;
        vec3 c = mix(vec3(.050, .030, .044), vec3(.085, .052, .068), face);
        vec3 d = face > 1.5 ? vec3(1., .678, .855) : face > .8 ? vec3(.969, .475, .729) : vec3(.694, .541, .910);
        if (face > 1.5 && high < .01) d = mix(d, haze, .45);
        if (face < 1.5) {
            vec2 cell = floor(vUv), at = fract(vUv), w = fwidth(vUv);
            float busy = .10 + .45 * pow(fract(seed * 7.13), 1.6);
            float n = hash(cell + seed * 91.7), row = hash(vec2(cell.y, seed * 53.1));
            float lit = step(1. - busy, n) + step(.93, row) * .8;
            float glow = lit * (.35 + 1.3 * pow(hash(cell * 1.7 + seed), 3.));
            glow *= 1. - .5 * step(.985, n) * (.5 + .5 * sin(time * 1.3 + n * 900.));
            vec2 e = smoothstep(vec2(.18) - w, vec2(.18) + w, at) * (1. - smoothstep(vec2(.8) - w, vec2(.8) + w, at));
            float shape = mix(e.x * e.y, .38, smoothstep(.4, 1.1, max(w.x, w.y)));
            float t = hash(cell.yx + seed * 3.);
            vec3 tint = t < .62 ? vec3(1., .86, .76) : t < .86 ? vec3(1., .60, .58) : vec3(.80, .82, 1.);
            c += tint * glow * shape * 1.3;
            vec3 pane = t < .6 ? vec3(1., .196, .580) : vec3(1., .976, .839);
            d = mix(d, pane, min(1., lit * 1.2) * shape * .9);
        }
        c += vec3(.62, .27, .29) * exp(-high * 2.2) * .34;
        c = mix(c, d, day);
        c = mix(c, haze, 1. - exp(-pow(vDist * .043, 2.)));
        c += (hash(gl_FragCoord.xy + fract(time) * 61.) - .5) * .022;
        color = vec4(c, 1.);
    }`;

    const ROWS = 33;
    const STEP = 2.2;
    const LOOP = ROWS * STEP;
    const STREETS = 4 * 6;

    function buildCity() {
        let seed = 29;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const R = 10;
        const out = [];
        const flat = [[0, 0], [0, 0], [0, 0], [0, 0]];
        const walls = [
            (a, h, z) => [a, h - R, z],
            (a, h, z) => [-a, R - h, z],
            (a, h, z) => [h - R, -a, z],
            (a, h, z) => [R - h, a, z],
        ];
        const quadOn = (at) => (pts, uvs, id, face) =>
            [0, 1, 2, 0, 2, 3].forEach((i) => out.push(...at(...pts[i]), ...uvs[i], id, pts[i][1], face));

        for (const at of walls) {
            quadOn(at)([[-R, 0, -2], [R, 0, -2], [R, 0, -120], [-R, 0, -120]], flat, 0.5, 2);
        }
        for (const at of walls) {
            const quad = quadOn(at);

            const box = (x, z, w, d, y0, y1, id) => {
                const l = x - w, r = x + w, f = z + d, b = z - d;
                const side = ([px, pz], [qx, qz], length, face) => {
                    const cols = Math.round(length * 12);
                    quad(
                        [[px, y0, pz], [qx, y0, qz], [qx, y1, qz], [px, y1, pz]],
                        [[0, y0 * 8.5], [cols, y0 * 8.5], [cols, y1 * 8.5], [0, y1 * 8.5]],
                        id, face
                    );
                };
                side([l, f], [r, f], w * 2, 1);
                side([l, b], [l, f], d * 2, 0.3);
                side([r, f], [r, b], d * 2, 0.5);
                quad([[l, y1, f], [r, y1, f], [r, y1, b], [l, y1, b]], flat, id, 2);
            };

            for (let row = 0; row < ROWS; row++) {
                const z = -4 - row * STEP;
                for (let a = -R + 1; a < R - 0.5; a += 2) {
                    if (rnd() < 0.1) continue;
                    const w = 0.65 + rnd() * 0.42;
                    const d = 0.7 + rnd() * 0.45;
                    const x = a + (rnd() - 0.5) * 0.4;
                    const zz = z + (rnd() - 0.5) * 0.4;
                    const h = 1.2 + Math.pow(rnd(), 2) * 5;
                    const id = rnd();
                    box(x, zz, w, d, 0, h, id);
                    if (h > 2.6 && rnd() < 0.6) box(x, zz, w * 0.62, d * 0.62, h, h + 0.5 + rnd() * 1.1, id);
                }
            }
        }
        return new Float32Array(out);
    }

    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        gl.attachShader(prog, shader);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        console.warn('city background:', gl.getProgramInfoLog(prog));
        canvas.remove();
        return;
    }
    gl.useProgram(prog);

    const city = buildCity();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, city, gl.STATIC_DRAW);
    for (const [name, length, offset] of [['pos', 3, 0], ['uv', 2, 12], ['info', 3, 20]]) {
        const i = gl.getAttribLocation(prog, name);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, length, gl.FLOAT, false, 32, offset);
    }
    const u = Object.fromEntries(
        ['roll', 'aspect', 'shift', 'travel', 'look', 'time', 'haze', 'day'].map((n) => [n, gl.getUniformLocation(prog, n)])
    );
    gl.enable(gl.DEPTH_TEST);

    const recall = (key) => {
        try { return parseFloat(sessionStorage.getItem(key)); } catch { return NaN; }
    };
    const saved = recall('city-roll');
    const REST = 0.16;
    let target = Number.isFinite(saved) ? saved : REST;
    let roll = Number.isFinite(saved) || still ? target : target - 1.3;
    let travel = recall('city-travel') || 0;
    let goal = travel;
    addEventListener('pagehide', () => {
        try {
            sessionStorage.setItem('city-roll', roll);
            sessionStorage.setItem('city-travel', travel % LOOP);
        } catch {}
    });

    const isLight = () => (root.classList.contains('light') ? 1 : 0);
    let day = isLight();

    const wide = () => innerWidth > 760;
    let last = null;
    let aimX = 0, aimY = 0, lookX = 0, lookY = 0, scrolled = scrollY;

    addEventListener('pointerdown', () => { last = null; });
    addEventListener('pointermove', (e) => {
        aimX = e.clientX / innerWidth - 0.5;
        aimY = e.clientY / innerHeight - 0.5;
        const x = e.clientX - innerWidth * (wide() ? 0.39 : 0.5);
        const y = e.clientY - innerHeight / 2;
        if (last) target -= (0.4 * (last.x * y - last.y * x)) / (x * x + y * y + 120 * 120);
        last = { x, y };
    });
    addEventListener('scroll', () => {
        target += (scrollY - scrolled) * 0.0009;
        scrolled = scrollY;
    }, { passive: true });

    if (!still) {
        const fly = (amount) => { goal += Math.max(-9, Math.min(9, amount)); };

        addEventListener('wheel', (e) => {
            if (!e.ctrlKey || !overCity(e)) return;
            e.preventDefault();
            fly(-e.deltaY * 0.3);
        }, { passive: false });

        let scale = 1;
        addEventListener('gesturestart', (e) => {
            scale = 1;
            if (overCity(e)) e.preventDefault();
        }, { passive: false });
        addEventListener('gesturechange', (e) => {
            if (!overCity(e)) return;
            e.preventDefault();
            fly(Math.log(e.scale / scale) * 25);
            scale = e.scale;
        }, { passive: false });
    }

    const FALL = 0.3;
    let fall = 0;
    let before = 0;
    function draw(ms) {
        const dt = Math.min(0.05, (ms - before) / 1000);
        before = ms;
        const t = still ? 0 : ms / 1000;
        if (!still) {
            roll += (target - roll) * (1 - Math.exp(-dt * 2.2));
            day += (isLight() - day) * (1 - Math.exp(-dt * 4));
            fall += (FALL - fall) * (1 - Math.exp(-dt * 0.25));
            goal += fall * dt;
            travel += (goal - travel) * (1 - Math.exp(-dt * 3.5));
            lookX += (aimX - lookX) * (1 - Math.exp(-dt * 3));
            lookY += (aimY - lookY) * (1 - Math.exp(-dt * 3));
            const sway = Math.max(-9, Math.min(9, (roll - target) * 7));
            root.style.setProperty('--sway', `${sway.toFixed(2)}deg`);
        }
        const haze = HAZE.map((v, i) => v + (DAY_HAZE[i] - v) * day);
        gl.clearColor(...haze, 1);
        gl.uniform3f(u.haze, ...haze);
        gl.uniform1f(u.day, day);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(u.roll, roll + Math.sin(t * 0.07) * 0.07);
        gl.uniform1f(u.aspect, innerWidth / innerHeight);
        gl.uniform1f(u.shift, wide() ? -0.22 : 0);
        gl.uniform2f(u.look, -lookX, lookY);
        gl.uniform1f(u.time, t);
        gl.uniform1f(u.travel, 0);
        gl.drawArrays(gl.TRIANGLES, 0, STREETS);
        const near = ((travel % LOOP) + LOOP) % LOOP;
        for (const start of [near, near - LOOP]) {
            gl.uniform1f(u.travel, start);
            gl.drawArrays(gl.TRIANGLES, STREETS, city.length / 8 - STREETS);
        }
        if (!still) requestAnimationFrame(draw);
    }

    function resize() {
        const d = Math.min(devicePixelRatio, 1.75);
        canvas.width = innerWidth * d;
        canvas.height = innerHeight * d;
        gl.viewport(0, 0, canvas.width, canvas.height);
        if (still) draw(0);
    }
    addEventListener('resize', resize);
    onSwitch = () => {
        if (!still) return;
        day = isLight();
        draw(0);
    };
    resize();
    if (!still) requestAnimationFrame(draw);
})();
