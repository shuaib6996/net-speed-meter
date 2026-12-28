import React, { useEffect, useRef } from 'react';

interface NetworkBackgroundProps {
  networkType: string;
}

interface BgTheme {
  primary: string;
  name: string;
}

const THEMES: Record<string, BgTheme> = {
  WiFi: { primary: 'rgba(100,181,246,OPACITY)', name: 'wifi' },
  'Mobile Data': { primary: 'rgba(255,138,101,OPACITY)', name: 'mobile' },
  '5G': { primary: 'rgba(0,223,193,OPACITY)', name: '5g' },
  '4G': { primary: 'rgba(255,183,77,OPACITY)', name: '4g' },
  '4G LTE': { primary: 'rgba(255,183,77,OPACITY)', name: '4g' },
  '4G / Broadband': { primary: 'rgba(0,223,193,OPACITY)', name: '4g-broadband' },
  '3G': { primary: 'rgba(255,107,107,OPACITY)', name: '3g' },
  Ethernet: { primary: 'rgba(124,77,255,OPACITY)', name: 'eth' },
  Offline: { primary: 'rgba(158,158,158,OPACITY)', name: 'offline' },
  Unknown: { primary: 'rgba(0,223,193,OPACITY)', name: 'unknown' },
};

interface Node3D {
  theta: number;
  phi: number;
  radius: number;
  speed: number;
  phiSpeed: number;
  size: number;
  pulse: number;
  pulseSpeed: number;
}

function lerpColor(c1: string, c2: string, t: number): string {
  const parse = (c: string) => {
    const m = c.match(/[\d.]+/g) || ['0', '223', '193', '0.5'];
    return { r: +m[0], g: +m[1], b: +m[2], a: +m[3] };
  };
  const a = parse(c1);
  const b = parse(c2);
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  const al = (a.a + (b.a - a.a) * t).toFixed(2);
  return `rgba(${r},${g},${bl},${al})`;
}

export const NetworkBackground: React.FC<NetworkBackgroundProps> = ({ networkType }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeStateRef = useRef<{ current: BgTheme; target: BgTheme; transition: number }>({
    current: THEMES.Unknown,
    target: THEMES.Unknown,
    transition: 1,
  });

  useEffect(() => {
    const nextTheme = THEMES[networkType] || THEMES.Unknown;
    const state = themeStateRef.current;
    if (nextTheme.name !== state.target.name) {
      state.current = state.target;
      state.target = nextTheme;
      state.transition = 0;
    }
  }, [networkType]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let nodeCount = 30;
    let maxDist = 160;
    let orbitSpeed = 0.00038;
    let focalLength = 380;
    let nodes: Node3D[] = [];
    let w = 0;
    let h = 0;
    let cx = 0;
    let cy = 0;
    let animId = 0;
    let isPaused = document.hidden;
    let resizeTimeout: number | undefined;

    const computeParams = (vw: number) => {
      if (vw <= 360) {
        nodeCount = 18;
        maxDist = 100;
        orbitSpeed = 0.00025;
        focalLength = 280;
      } else if (vw <= 480) {
        nodeCount = 24;
        maxDist = 130;
        orbitSpeed = 0.00032;
        focalLength = 320;
      } else if (vw <= 768) {
        nodeCount = 30;
        maxDist = 160;
        orbitSpeed = 0.00038;
        focalLength = 380;
      } else if (vw <= 1024) {
        nodeCount = 38;
        maxDist = 200;
        orbitSpeed = 0.00045;
        focalLength = 440;
      } else {
        nodeCount = 45;
        maxDist = 240;
        orbitSpeed = 0.0005;
        focalLength = 500;
      }
    };

    const createNode = (): Node3D => ({
      theta: Math.random() * Math.PI * 2,
      phi: (Math.random() - 0.5) * Math.PI * 0.7,
      radius: 60 + Math.random() * 200,
      speed: (0.3 + Math.random() * 1.2) * orbitSpeed,
      phiSpeed: (Math.random() - 0.5) * orbitSpeed * 0.5,
      size: 1.0 + Math.random() * 2.5,
      pulse: Math.random() * Math.PI * 2,
      pulseSpeed: 0.01 + Math.random() * 0.03,
    });

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      computeParams(vw);
      canvas.width = Math.floor(vw * dpr);
      canvas.height = Math.floor(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      w = vw;
      h = vh;
      cx = w / 2;
      cy = h / 2;
      // Preserve existing nodes across resizes instead of randomly resetting positions
      if (nodes.length === 0) {
        nodes = Array.from({ length: nodeCount }, createNode);
      } else if (nodes.length < nodeCount) {
        const extra = Array.from({ length: nodeCount - nodes.length }, createNode);
        nodes = [...nodes, ...extra];
      } else if (nodes.length > nodeCount) {
        nodes = nodes.slice(0, nodeCount);
      }
    };

    const debouncedResize = () => {
      if (resizeTimeout) window.clearTimeout(resizeTimeout);
      resizeTimeout = window.setTimeout(resize, 100);
    };

    const animate = () => {
      if (isPaused) {
        animId = 0;
        return;
      }
      ctx.clearRect(0, 0, w, h);
      const tState = themeStateRef.current;
      if (tState.transition < 1) {
        tState.transition = Math.min(1, tState.transition + 0.02);
      }

      const projected = nodes.map((n) => {
        n.theta += n.speed;
        n.phi += n.phiSpeed;
        n.pulse += n.pulseSpeed;
        if (n.phi > Math.PI * 0.35) n.phiSpeed = -Math.abs(n.phiSpeed);
        if (n.phi < -Math.PI * 0.35) n.phiSpeed = Math.abs(n.phiSpeed);

        const cosP = Math.cos(n.phi);
        const sinP = Math.sin(n.phi);
        const cosT = Math.cos(n.theta);
        const sinT = Math.sin(n.theta);
        const x3 = n.radius * cosP * cosT;
        const y3 = n.radius * cosP * sinT;
        const z3 = n.radius * sinP;
        const scale = focalLength / (focalLength + z3 + 200);
        return { x: cx + x3 * scale, y: cy + y3 * scale * 0.6, scale, node: n };
      });

      const nodeColor =
        tState.transition >= 1
          ? tState.target.primary.replace('OPACITY', '0.9')
          : lerpColor(
              tState.current.primary.replace('OPACITY', '0.9'),
              tState.target.primary.replace('OPACITY', '0.9'),
              tState.transition
            );
      const lineColor =
        tState.transition >= 1
          ? tState.target.primary.replace('OPACITY', '0.25')
          : lerpColor(
              tState.current.primary.replace('OPACITY', '0.25'),
              tState.target.primary.replace('OPACITY', '0.25'),
              tState.transition
            );

      for (let i = 0; i < projected.length; i++) {
        for (let j = i + 1; j < projected.length; j++) {
          const dx = projected[i].x - projected[j].x;
          const dy = projected[i].y - projected[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < maxDist) {
            const zAvg = (projected[i].scale + projected[j].scale) / 2;
            const alpha = (1 - dist / maxDist) * 0.5 * zAvg;
            ctx.beginPath();
            ctx.moveTo(projected[i].x, projected[i].y);
            ctx.lineTo(projected[j].x, projected[j].y);
            ctx.strokeStyle = lineColor.replace(/[\d.]+\)$/, `${(alpha * 0.25).toFixed(2)})`);
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        }
      }

      for (const p of projected) {
        const pulseSize = p.node.size * (1 + 0.3 * Math.sin(p.node.pulse));
        const nodeAlpha = 0.5 + 0.5 * p.scale;
        const glowGrad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, pulseSize * 3);
        glowGrad.addColorStop(0, nodeColor.replace(/[\d.]+\)$/, `${(nodeAlpha * 0.4).toFixed(2)})`));
        glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath();
        ctx.arc(p.x, p.y, pulseSize * 3, 0, Math.PI * 2);
        ctx.fillStyle = glowGrad;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(p.x, p.y, pulseSize * p.scale, 0, Math.PI * 2);
        ctx.fillStyle = nodeColor.replace(/[\d.]+\)$/, `${nodeAlpha.toFixed(2)})`);
        ctx.fill();
      }

      animId = window.requestAnimationFrame(animate);
    };

    const onVisibilityChange = () => {
      isPaused = document.hidden;
      if (!isPaused && animId === 0) {
        animId = window.requestAnimationFrame(animate);
      }
    };

    resize();
    window.addEventListener('resize', debouncedResize);
    window.addEventListener('orientationchange', debouncedResize);
    window.visualViewport?.addEventListener('resize', debouncedResize);
    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!isPaused) animate();

    return () => {
      if (animId) window.cancelAnimationFrame(animId);
      if (resizeTimeout) window.clearTimeout(resizeTimeout);
      window.removeEventListener('resize', debouncedResize);
      window.removeEventListener('orientationchange', debouncedResize);
      window.visualViewport?.removeEventListener('resize', debouncedResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  return <canvas id="bgCanvas" ref={canvasRef} />;
};
