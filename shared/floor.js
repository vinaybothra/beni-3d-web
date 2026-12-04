// Standing on the floor: however Beni is turned or posed, its lowest point rests on the floor and
// nothing sinks into it. A few hundred points sampled from every drawn part find that lowest point.
import * as THREE from 'three';

// rig: the robot; model: what is moved to stand it on the floor. Returns lowest() (world y of the lowest
// point now) and sample() (call again when the parts change).
export function floorContact(rig, model){
  const samples = [];
  function sample(){                                      // again once the detailed parts replace the built-in ones
    samples.length = 0; rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => {
      if(!o.visible) return;
      if(o.isInstancedMesh){                                   // tread blocks: their centres, plus half a block
        const pts = new Float32Array(o.count*3), m = new THREE.Matrix4();
        for(let i=0;i<o.count;i++){ o.getMatrixAt(i, m); pts.set([m.elements[12], m.elements[13], m.elements[14]], i*3); }
        samples.push({ o, pts, pad:0.11 });
      } else if(o.isMesh && o.geometry.attributes.position){
        const p = o.geometry.attributes.position, step = Math.max(1, Math.floor(p.count/90)), pts = [];
        for(let i=0;i<p.count;i+=step) pts.push(p.getX(i), p.getY(i), p.getZ(i));
        samples.push({ o, pts:new Float32Array(pts), pad:0 });
      }
    });
  }
  sample();
  function lowest(){
    model.updateMatrixWorld(true);
    let min = Infinity;
    for(const { o, pts, pad } of samples){
      const e = o.matrixWorld.elements, a = e[1], b = e[5], c = e[9], d = e[13] - pad;
      for(let i=0;i<pts.length;i+=3){ const y = a*pts[i] + b*pts[i+1] + c*pts[i+2] + d; if(y < min) min = y; }
    }
    return min;
  }
  return { sample, lowest };
}
