// The water reflection: a mirrored copy of Beni under the floor it stands on. The copy shares geometry
// but has its own materials, which fade with depth and are never drawn above the floor. A second,
// depth-only copy is drawn first so the see-through reflection never shows its own insides.
import * as THREE from 'three';

// Returns sync() (call before each frame is drawn), rebuild() (after the parts change) and strength
// (a uniform: 1 = full reflection, 0 = none).
export function waterReflection(scene, model, FLOOR_Y){
  const FADE = 13, REFLECT = 0.34;        // fade depth (cm) and peak strength
  const mirror = new THREE.Group();
  mirror.position.y = 2*FLOOR_Y; mirror.scale.y = -1;     // reflect about y = FLOOR_Y
  function copyOf(){ const c = model.clone();              // glow sprites don't reflect
    const drop = []; c.traverse(o=>{ if(o.isSprite) drop.push(o); }); drop.forEach(o=>o.parent.remove(o)); return c; }
  const nodes = o => { const a = []; o.traverse(n=>{ if(!n.isSprite) a.push(n); }); return a; };
  let reflection, prepass, src, dstA, dstB;
  const reflU = { value:1 };                               // 1 = full reflection; fades out on the way into the game
  function waterFade(m, colour){
    m.customProgramCacheKey = () => 'water' + (colour ? 1 : 0);
    m.onBeforeCompile = sh => {
      sh.uniforms.uRefl = reflU;
      sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <project_vertex>',
        `#include <project_vertex>
    vec4 wpos = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wpos = instanceMatrix * wpos;
    #endif
    vWY = (modelMatrix * wpos).y;`);
      // a mirror image is lit like the real thing, so un-mirror the normal before lighting
      sh.fragmentShader = 'uniform float uRefl;\nvarying float vWY;\n' + sh.fragmentShader.replace('#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
    { vec3 wn = normal * mat3(viewMatrix); wn.y = -wn.y; normal = mat3(viewMatrix) * wn; nonPerturbedNormal = normal; }`)
        .replace('#include <dithering_fragment>',
        `#include <dithering_fragment>
    if(vWY > ${FLOOR_Y.toFixed(3)}) discard;` + (colour ? `
    gl_FragColor.a *= uRefl * ${REFLECT.toFixed(3)} * clamp(1.0 - (${FLOOR_Y.toFixed(3)} - vWY) / ${FADE.toFixed(3)}, 0.0, 1.0);` : ''));
    };
  }
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite:false }); waterFade(depthOnly, false);
  const reflMats = new Map();          // original material → reflection's copy
  function buildReflection(){          // again once the real robot's shape has loaded
    if(reflection) mirror.remove(prepass, reflection);
    reflection = copyOf(); prepass = copyOf();
    src = nodes(model); dstA = nodes(reflection); dstB = nodes(prepass);
    reflection.traverse(o=>{
      o.castShadow = false; o.receiveShadow = false;
      if(!o.material) return;
      if(!reflMats.has(o.material)){ const c=o.material.clone(); waterFade(c, true);
        c.transparent = true; c.depthWrite = false; c.depthFunc = THREE.LessEqualDepth; reflMats.set(o.material, c); }
      o.material = reflMats.get(o.material);
    });
    prepass.traverse(o=>{ o.castShadow = false; o.receiveShadow = false; if(o.material) o.material = depthOnly; });
    mirror.add(prepass, reflection);
  }
  buildReflection(); scene.add(mirror);
  // the detailed parts arrived: the copies follow their materials' sides, then the copy is made again
  function rebuild(){ reflMats.forEach((c, m) => { c.side = m.side; c.needsUpdate = true; }); buildReflection(); }

  function syncReflection(){
    for(let i=0;i<src.length;i++){ const s = src[i];
      const a = dstA[i], b = dstB[i];
      a.position.copy(s.position); a.quaternion.copy(s.quaternion); a.scale.copy(s.scale);
      b.position.copy(s.position); b.quaternion.copy(s.quaternion); b.scale.copy(s.scale); }
    for(const [m, c] of reflMats){
      c.color.copy(m.color);
      if(m.roughness !== undefined){ c.roughness = m.roughness; if(m.clearcoat !== undefined){ c.clearcoat = m.clearcoat; c.bumpScale = m.bumpScale; } }
    }
  }
  return { sync:syncReflection, rebuild, strength:reflU };
}
