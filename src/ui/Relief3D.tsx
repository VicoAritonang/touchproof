import { useEffect, useRef } from 'react';
import { AmbientLight, DataTexture, DirectionalLight, LinearFilter, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RedFormat, Scene, SRGBColorSpace, UnsignedByteType, WebGLRenderer } from 'three';
import { heightMap } from '../core/drawing';
import { compile, type Figure } from '../core/figure';

/** The page as an object you could pick up. Drag to tilt it. Height is exaggerated four times. */
export default function Relief3D({ figure }: { figure: Figure }) {
  const host = useRef<HTMLDivElement>(null);
  const tilt = useRef({ x: -0.8, y: 0.28 });
  useEffect(() => {
    const el = host.current!;
    const renderer = new WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.outputColorSpace = SRGBColorSpace;
    el.append(renderer.domElement);
    const scene = new Scene(), camera = new PerspectiveCamera(32, 1, 1, 2000);
    camera.position.z = 500;
    renderer.setClearColor(0x8f948d);
    const g = heightMap(compile(figure)), n = 400, geo = new PlaneGeometry(200, 200, n, n), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.min(g.w - 1, Math.floor(((pos.getX(i) + 100) / 200) * g.w)), y = Math.min(g.h - 1, Math.floor(((100 - pos.getY(i)) / 200) * g.h));
      pos.setZ(i, g.data[y * g.w + x] * 4);
    }
    geo.computeVertexNormals();
    const px = new Uint8Array(g.w * g.h);
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) px[(g.h - 1 - y) * g.w + x] = 255 - g.data[y * g.w + x] * 120;
    const tex = new DataTexture(px, g.w, g.h, RedFormat, UnsignedByteType);
    tex.magFilter = tex.minFilter = LinearFilter; tex.needsUpdate = true;
    const mat = new MeshStandardMaterial({ roughness: 0.75 });
    mat.onBeforeCompile = (s) => { s.uniforms.ink = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vInk;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvInk = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D ink;\nvarying vec2 vInk;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= texture2D(ink, vInk).r;'); };
    const mesh = new Mesh(geo, mat);
    scene.add(mesh, new AmbientLight(0xffffff, 0.75));
    const sun = new DirectionalLight(0xfff6e0, 2.6);
    sun.position.set(-190, 170, 75); scene.add(sun);
    const draw = () => { const s = el.clientWidth; renderer.setSize(s, s); mesh.rotation.set(tilt.current.x, 0, tilt.current.y); renderer.render(scene, camera); };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(el);
    let from: [number, number, number, number] | null = null;
    const down = (e: PointerEvent) => { from = [e.clientX, e.clientY, tilt.current.x, tilt.current.y]; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!from) return; tilt.current = { x: Math.max(-1.35, Math.min(0, from[2] + (e.clientY - from[1]) / 160)), y: from[3] + (e.clientX - from[0]) / 160 }; draw(); };
    const up = () => { from = null; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
    return () => { watch.disconnect(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); geo.dispose(); mat.dispose(); tex.dispose(); renderer.dispose(); renderer.domElement.remove(); };
  }, [figure]);
  return <div ref={host} className="solid" role="img" aria-label={`${figure.title} as a solid page. Drag to tilt.`} />;
}
