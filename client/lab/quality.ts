import * as T from "three";
export type Quality="low"|"medium"|"high";
export const profiles={low:{pixel:1,sparks:14,shadows:0},medium:{pixel:1.4,sparks:38,shadows:512},high:{pixel:1.8,sparks:62,shadows:1024}};
export function configure(renderer:T.WebGLRenderer,light:T.DirectionalLight,quality:Quality){
  const options=profiles[quality];
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,options.pixel));
  renderer.shadowMap.enabled=options.shadows>0;
  light.shadow.map?.dispose();
  light.shadow.map=null;
  light.shadow.mapSize.setScalar(options.shadows||512);
  light.shadow.needsUpdate=true;
}
