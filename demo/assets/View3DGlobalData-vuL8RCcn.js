import{B as e,C as t,E as n,J as r,O as i,S as a,V as o,W as s,c,o as l,p as u,r as d,s as f,t as p}from"./Geometry-Bd26Qp5j.js";import{$ as m,$t as h,A as g,At as _,Bt as v,C as y,Ct as b,E as x,I as S,K as C,M as w,P as T,Q as E,S as D,St as O,T as k,Vt as A,W as j,X as M,_ as N,at as P,b as ee,bt as te,d as ne,et as re,f as ie,j as ae,k as oe,ln as se,m as ce,mt as le,nt as F,on as I,ot as ue,p as de,rn as L,sn as et,st as tt,v as R,w as nt,x as rt,y as it,z as at}from"./MeshPipe-BYPi6dZE.js";import{d as z,n as ot}from"./State-BRdJPCMR.js";import{n as st,r as B}from"./RenderTarget-Bn4kT86P.js";import{t as ct}from"./GCManagedHash-B28zCKUS.js";import{t as lt}from"./RenderTexture-DZLUvRIO.js";import{t as ut}from"./BufferResource-BjpOQy36.js";var dt=class extends ut{constructor(e){super(e),this.buffer.off(`change`,this.onBufferChange,this)}},en=1024,V=16;function tn(e,t){let n=e,r=t;for(;r;)[n,r]=[r,n%r];return e/n*t}var nn=class{data;_retiredTextures=[];texture;_buffer=null;_retiredBuffers=[];_alignment=0;_texelsPerUnit=0;_end=0;_freePlaces=new Map;_dirtyQueue=[];_dirtyCount=0;_ranges=new Uint32Array(64);bufferVersion=0;_bufferCallBytes=0;constructor(e){let{alignment:t,rendererType:r}=e;if(!(t>0))throw Error(`MaterialDataStoreBuffer: renderer.limits.minUniformBufferOffsetAlignment is ${t}; the limits system fills it in after the renderer has a context`);this._alignment=tn(t,V),this._texelsPerUnit=this._alignment/V,this._bufferCallBytes=r===l.WEBGPU?g:1/0,this.data=new Float32Array(E(en*4)),this.texture=new n({source:m(this.data)})}enqueueDirty(e){this.data&&!e._storeQueued&&(e._storeQueued=!0,this._dirtyQueue[this._dirtyCount++]=e)}register(e){let t=e._uploadQueue;(t!==this||e.materialIndex===-1)&&(t&&t!==this&&t.remove(e),e._uploadQueue=this,e._storeQueued=!1,this._allocate(e),this.enqueueDirty(e))}remove(e){let t=e.materialIndex;if(t<0||(e.materialIndex=-1,e._uploadQueue=null,e._storeQueued=!1,!this.data))return;let n=this._units(e),r=this._freePlaces.get(n);r||this._freePlaces.set(n,r=[]),r.push(t)}uniformResource(e){let t=this._buffer??=new w({data:this.data,usage:d.UNIFORM|d.COPY_DST,label:`MaterialStore`}),n=e.materialIndex*V,r=e._uniformResource;return r&&r.buffer===t&&r.offset===n?r:(r?.destroy(!1),r=e._uniformResource=new dt({buffer:t,offset:n,size:this._units(e)*this._alignment}))}update(){let e=this._dirtyQueue,t=this._dirtyCount;if(t===0)return;this._dirtyCount=0;let n=this.data,r=0,i=0,a=1/0,o=-1/0;for(let s=0;s<t;s++){let t=e[s];if(e[s]=null,t._uploadQueue!==this)continue;t._storeQueued=!1;let c=t.data._f32,l=t.materialIndex*4,u=l+c.length;if(n.set(c,l),r*2+2>this._ranges.length){let e=new Uint32Array(this._ranges.length*2);e.set(this._ranges),this._ranges=e}this._ranges[r*2]=l,this._ranges[r*2+1]=u,r++,i+=u-l,l<a&&(a=l),u>o&&(o=u)}if(r===0)return;let s=this._ranges,c=(o-a)*4,l=i*4,u=this.texture.source;if(r*16384+l<c)for(let e=0;e<r;e++)F(u,s[e*2],s[e*2+1]);else F(u,a,o);let d=this._buffer;if(d){if(c>=ae&&r*this._bufferCallBytes+l<c)for(let e=0;e<r;e++){let t=s[e*2];d.update((s[e*2+1]-t)*4,t*4)}else d.update(c,a*4)}}destroy(){if(this.data){this._buffer?.destroy();for(let e=0;e<this._retiredBuffers.length;e++)this._retiredBuffers[e].destroy();for(let e=0;e<this._retiredTextures.length;e++)this._retiredTextures[e].destroy(!0);this.texture.destroy(!0),this.data=null,this._buffer=null,this._retiredBuffers=null,this._retiredTextures=null,this.texture=null,this._freePlaces=null,this._dirtyQueue=null,this._dirtyCount=0,this._ranges=null}}_units(e){return Math.ceil(e.data._f32.byteLength/this._alignment)}_allocate(e){if(e.materialIndex>=0)return;let t=this._units(e),n=this._freePlaces.get(t)?.pop();if(n===void 0){let e=(this._end+t)*this._alignment;e>this.data.byteLength&&this._expand(e/4),n=this._end*this._texelsPerUnit,this._end+=t}e.materialIndex=n}_expand(e){let t=this.data.length*2;t<e&&(t=e),t=E(t);let r=new Float32Array(t);r.set(this.data),this.data=r,this._retiredTextures.push(this.texture),this.texture=new n({source:m(this.data)}),this._buffer&&=(this._retiredBuffers.push(this._buffer),null),this.bufferVersion++}},rn={bindGroups:[`local`],gpu:{bindGroups:[`local`],gpu:`
{{header}}

fn geometrySchlickGGX(NdotV: f32, roughness: f32) -> f32 {
   let a = roughness;
   let k = (a * a) / 2.0;
   
   return NdotV / (NdotV * (1.0 - k) + k);
}

fn geometrySmith(N: vec3<f32>, V: vec3<f32>, L: vec3<f32>, roughness: f32) -> f32 {
   let NdotV = max(dot(N, V), 0.0);
   let NdotL = max(dot(N, L), 0.0);
   let ggx1 = geometrySchlickGGX(NdotV, roughness);
   let ggx2 = geometrySchlickGGX(NdotL, roughness);
   
   return ggx1 * ggx2;
}

fn integrateBRDF(NdotV: f32, roughness: f32, sampleCount: u32) -> vec2<f32> {
   let V = vec3<f32>(sqrt(1.0 - NdotV * NdotV), 0.0, NdotV);
   let N = vec3<f32>(0.0, 0.0, 1.0);
   
   var A = 0.0;
   var B = 0.0;
   
   for (var i = 0u; i < sampleCount; i++) {
       let Xi = hammersley(i, sampleCount);
       let H = importanceSampleGGX(Xi, N, roughness);
       let L = normalize(2.0 * dot(V, H) * H - V);
       
       let NdotL = max(L.z, 0.0);
       let NdotH = max(H.z, 0.0);
       let VdotH = max(dot(V, H), 0.0);
       
       if NdotL > 0.0 {
           let G = geometrySmith(N, V, L, roughness);
           let G_Vis = (G * VdotH) / (NdotH * NdotV);
           let Fc = pow(1.0 - VdotH, 5.0);
           
           A += (1.0 - Fc) * G_Vis;
           B += Fc * G_Vis;
       }
   }
   
   A = A / f32(sampleCount);
   B = B / f32(sampleCount);
   
   return vec2<f32>(A, B);
}

@vertex
fn mainVertex(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  output.position = vec4<f32>(input.aPosition, 0.0, 1.0);
  output.vUv = vec2<f32>(input.aPosition.x * 0.5 + 0.5, -input.aPosition.y * 0.5 + 0.5);
  return output;
}

@fragment
fn mainFragment(input: FragmentInput) -> @location(0) vec4<f32> {
   let NdotV = input.vUv.x;
   let roughness = input.vUv.y;
   
   let clampedNdotV = max(NdotV, 0.001);
   
   let clampedRoughness = max(roughness, 0.01);
   
   let result = integrateBRDF(clampedNdotV, clampedRoughness, u32(local.sampleCount));
   
   return vec4<f32>(result.x, result.y, 0.0, 1.0);
}
`}.gpu,gl:{bindGroups:[`local`],gl:{vertex:`#version 300 es
      {{header}}
      void main() {
          gl_Position = vec4(aPosition, 0.0, 1.0);
          vUv = aPosition * 0.5 + 0.5;
      }
    `,fragment:`#version 300 es
      {{header}}

      float geometrySchlickGGX(float NdotV, float roughness) {
          float a = roughness;
          float k = (a * a) / 2.0;
          return NdotV / (NdotV * (1.0 - k) + k);
      }

      float geometrySmith(vec3 N, vec3 V, vec3 L, float roughness) {
          float NdotV = max(dot(N, V), 0.0);
          float NdotL = max(dot(N, L), 0.0);
          float ggx1 = geometrySchlickGGX(NdotV, roughness);
          float ggx2 = geometrySchlickGGX(NdotL, roughness);
          return ggx1 * ggx2;
      }

      vec2 integrateBRDF(float NdotV, float roughness, uint sampleCount) {
          vec3 V = vec3(sqrt(1.0 - NdotV * NdotV), 0.0, NdotV);
          vec3 N = vec3(0.0, 0.0, 1.0);

          float A = 0.0;
          float B = 0.0;

          for(uint i = 0u; i < sampleCount; i++) {
              vec2 Xi = hammersley(i, sampleCount);
              vec3 H = importanceSampleGGX(Xi, N, roughness);
              vec3 L = normalize(2.0 * dot(V, H) * H - V);

              float NdotL = max(L.z, 0.0);
              float NdotH = max(H.z, 0.0);
              float VdotH = max(dot(V, H), 0.0);

              if(NdotL > 0.0) {
                  float G = geometrySmith(N, V, L, roughness);
                  float G_Vis = (G * VdotH) / (NdotH * NdotV);
                  float Fc = pow(1.0 - VdotH, 5.0);

                  A += (1.0 - Fc) * G_Vis;
                  B += Fc * G_Vis;
              }
          }

          return vec2(A / float(sampleCount), B / float(sampleCount));
      }

      out vec4 fragColor;

      void main() {
          float NdotV = vUv.x;
          float roughness = vUv.y;
          float clampedNdotV = max(NdotV, 0.001);
          float clampedRoughness = max(roughness, 0.01);
          
          vec2 result = integrateBRDF(clampedNdotV, clampedRoughness, uint(sampleCount));
          fragColor = vec4(result.x, result.y, 0.0, 1.0);
      }
    `}}.gl};function an(e){let{renderer:t}=e,r=e.size??256,i=e.sampleCount??1024,a={name:`brdfLut`,requires:[S],attributes:{aPosition:`float32x2`},interStage:{vUv:`vec2<f32>`},bindings:{local:{sampleCount:`f32`}}},o=new f({local:new c({sampleCount:{value:i,type:`f32`}})}),s=t.material3d.compileIsolatedShader([a],rn,{0:o}),l=lt.create({width:r,height:r,format:`rg16float`}).source,u=new n({source:l}),d=at(),p=t.renderTarget.renderTarget?t.renderTarget.getBindState():null;return t.renderTarget.bind({target:l,clear:!0}),t.encoder.draw({geometry:d,shader:s,state:ot.default2d}),p&&t.renderTarget.bind(p),o.destroy(),s.destroy(),u}var on=class{static extension={type:[r.WebGLSystem,r.WebGPUSystem],name:`environment3d`};_renderer;_brdfLutTexture;_prefilteredEnvironments=new Map;_onEnvironmentDestroy=e=>{this._prefilteredEnvironments.get(e)?.source.unload(),this._prefilteredEnvironments.delete(e)};constructor(e){this._renderer=e}contextChange(){this._brdfLutTexture=void 0;for(let e of this._prefilteredEnvironments.keys())e.off(`destroy`,this._onEnvironmentDestroy);this._prefilteredEnvironments.clear()}getBrdfLut(){return this._brdfLutTexture||=an({renderer:this._renderer})}getPrefilteredEnvironment(e){if(!(e instanceof se)||e.source.destroyed)return ue.source;let t=this._prefilteredEnvironments.get(e.source);return t||(t=T({renderer:this._renderer,sourceTexture:e}),this._prefilteredEnvironments.set(e.source,t),e.source.once(`destroy`,this._onEnvironmentDestroy)),t.source}destroy(){this._brdfLutTexture?.destroy(!0),this._brdfLutTexture=void 0;for(let[e,t]of this._prefilteredEnvironments)e.off(`destroy`,this._onEnvironmentDestroy),t.destroy(!0);this._prefilteredEnvironments=null}},sn={hard:0,pcf:.1,"pcf-high":.1},cn=new I,ln=new I,H=new Float64Array(4);function un(e,t,n,r,i){i.length=n;for(let a=1;a<=n;a++){let o=a/n,s=e*(t/e)**+o,c=e+(t-e)*o;i[a-1]=r*s+(1-r)*c}return i}function dn(e,t){cn.getInverse(e.viewProjection),ln.multiplyMatrices(t,cn)}function er(e,t){let n=ln.elements,r=1/0,i=-1/0,a=0,o=0;for(let s=0;s<2;s++){let c=s===0?e:t;for(let e=-1;e<=1;e+=2)for(let t=-1;t<=1;t+=2){let s=n[0]*t+n[4]*e+n[8]*c+n[12],l=n[1]*t+n[5]*e+n[9]*c+n[13],u=n[2]*t+n[6]*e+n[10]*c+n[14],d=n[3]*t+n[7]*e+n[11]*c+n[15],f=u/d;a+=s/d,o+=l/d,f<r&&(r=f),f>i&&(i=f)}}H[0]=r,H[1]=i,H[2]=a*.125,H[3]=o*.125}function tr(e,t){let n=e.projection.elements;return(n[10]*-t+n[14])/(n[11]*-t+n[15])}function U(e,t,n){let r=e.elements,i=1/(t-n);r[10]=i,r[14]=t*i}function W(e,t,n){let r=2*t/n;return Math.floor(e/r)*r}function nr(e,t,n,r,i,a=!0){er(tr(e,t),tr(e,n));let o=e.projection.elements,s=e.mode===`perspective`,c=s?n:1,l=s?n-t:0,u=(c+l*Math.abs(e.viewOffset.y))/o[5],d=(c+l*Math.abs(e.viewOffset.x))/o[0],f=(n-t)*.5,p=Math.sqrt(d*d+u*u+f*f),m=-H[1]-p*ir,h=-H[0],g=W(H[2],p,i),_=W(H[3],p,i);return r.makeOrthographic(g-p,g+p,_+p,_-p,m,h),a&&U(r,m,h),G(m,h,p)}var rr=new L,ir=40;function G(e,t,n){let r=t-e;return(r-36*n)/r}function ar(e,t,n,r,i=!0){e.applyMatrix4(t,rr);let{min:a,max:o}=rr,s=(o.x-a.x)*.5*1.1,c=(o.y-a.y)*.5*1.1,l=W((a.x+o.x)*.5,s,r),u=W((a.y+o.y)*.5,c,r),d=Math.max(s,c),f=-o.z-d*ir,p=-a.z;return n.makeOrthographic(l-s,l+s,u+c,u-c,f,p),i&&U(n,f,p),G(f,p,d)}function or(e,t,n){return new c({uGlobalLightParams:{value:new Float32Array([0,0,0,0]),type:`vec4<f32>`},uTime:{value:0,type:`f32`},uFogColor:{value:new Float32Array([0,0,0]),type:`vec3<f32>`},uDisplayExposure:{value:1,type:`f32`},uFogParams:{value:new Float32Array([0,0,0]),type:`vec3<f32>`},uExposure:{value:1,type:`f32`},uHemisphereSky:{value:new Float32Array([0,0,0]),type:`vec3<f32>`},uHemisphereGround:{value:new Float32Array([0,0,0]),type:`vec3<f32>`},uHemisphereUp:{value:new Float32Array([0,1,0]),type:`vec3<f32>`},...n,uLightData:{value:e,type:`vec4<f32>`,size:128},uShadowData:{value:t,type:`vec4<f32>`,size:96}},{isStatic:!0,ubo:!0})}function sr(e,t,n){let r=e.passByBit[A.SHADOW];r?.beginFrame(e);let i=n.globalUniformGroup.uniforms,a=i.uGlobalLightParams;a[0]=0,a[1]=0,a[2]=0;let o=e.environment;o!==null&&!(o instanceof se)&&de(o,i.uHemisphereSky,i.uHemisphereGround,i.uHemisphereUp);let s=e._lightDataList;s.reset();for(let n=0;n<t.length;n++){let i=t[n];i._worldVisible&&(i.type===`ambient`?C(a,0,i.color,i.intensity):s.count>=32||(r?.prepareShadow(i,e),s.add(i)))}a[3]=s.count}var K={target:null,clear:B.NONE},cr=new o,lr={name:`colorOutputDraw`,attributes:{aPosition:`float32x2`},bindings:{local:{uSource:`texture_2d<f32>`,uOffset:`vec2<f32>`}}},ur={bindGroups:[`local`],gpu:`
{{header}}

@vertex
fn mainVertex(input: VertexInput) -> VertexOutput {
  var output: VertexOutput;
  output.position = vec4<f32>(input.aPosition, 0.0, 1.0);
  return output;
}

@fragment
fn mainFragment(input: FragmentInput) -> @location(0) vec4<f32> {
  let fxColor = textureLoad(uSource, vec2<i32>(input.position.xy + local.uOffset), 0);
  var finalColor = fxColor.rgb;
  {{fragmentEnd}}
  return vec4<f32>(finalColor, fxColor.a);
}
`,gl:{vertex:`#version 300 es

{{header}}

void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`,fragment:`#version 300 es

{{header}}

out vec4 fragColor;

void main() {
  vec4 fxColor = texelFetch(uSource, ivec2(gl_FragCoord.xy + uOffset), 0);
  vec3 finalColor = fxColor.rgb;
  {{end}}
  fragColor = vec4(finalColor, fxColor.a);
}
`}},dr=class{_renderer;_uniforms=new c({uOffset:{value:new Float32Array(2),type:`vec2<f32>`}});_bindGroup;_shaders=new Map;_state;constructor(e){this._renderer=e,this._bindGroup=new f({local:this._uniforms,uSource:n.WHITE.source});let t=new ot;t.blend=!1,t.depthTest=!1,t.depthMask=!1,t.culling=!1,this._state=t}draw(e,t,r,i){let a=this._renderer,{viewport:o}=t,s=r.frame,c=r.source.resolution,l=Math.round(s.x*c),u=Math.round(s.y*c),d=this._uniforms.uniforms.uOffset;d[0]=o.x-l,d[1]=o.y-u,this._uniforms.update();let f=`uniformBatch`in a.renderPipes?a.renderPipes.uniformBatch.getUboResource(this._uniforms):this._uniforms;this._bindGroup.setResource(f,`local`),this._bindGroup.setResource(t.target.colorTexture,`uSource`);let p=this._shaders.get(i);p||(p=a.material3d.compileIsolatedShader([lr,...ne(i)],ur,{0:this._bindGroup}),this._shaders.set(i,p)),K.target=r,K.clear=r.noFrame?B.COLOR:B.NONE,a.renderTarget.bind(K),K.target=null,e.setViewport(cr.set(l,u,o.width,o.height)),a.encoder.draw({geometry:at(),shader:p,state:this._state}),this._bindGroup.setResource(n.WHITE.source,`uSource`)}destroy(){for(let e of this._shaders.values())e.destroy();this._shaders=null,this._bindGroup.destroy()}},ei=new I,ti=new et,ni=new s,ri=new et,ii=16,ai=20,oi=.001,si=.15,ci=3,li=50,ui=.15,q=256,di=`Shadow: shadow.bounds and shadow.cascades are both set — cascades take precedence and the bounds box is ignored. Use bounds for a fixed region or cascades for a camera-following shadow, not both.`,ea=`Shadow auto-fit box spans a large scene, so shadows may look soft. Raise view3d.shadowQuality, set light.shadow.bounds to the area that needs shadows, or, for a scene the camera roams across, enable cascades: light.shadow.cascades = 3.`,ta=`Too many shadow maps for the shadow budget of 16: each shadow-casting light takes one, or one per cascade. Lights past the budget render without shadows.`,na=class extends v{_renderTarget=null;_layerCount=0;_quality=`medium`;_frameCount=0;_hasCastersValue=!1;_hasCastersFrame=-1;_sceneCasterBounds=new L;_sceneBoundsFrame=-1;_destroyed=!1;targetVersion=0;_view3d=null;_drawOptions={passBit:this.bit,mode:nt.DEPTH,cameraData:null,cullFrustum:null,passUid:-1,sort:`key`,cacheable:!0};shadowMapHandle;_shadowMapBinding;constructor(e){super(e),this.shadowMapHandle=e.shadowMapHandle}get renderTarget(){return this._renderTarget===null&&(this._renderTarget=rt(this._quality,Math.max(this._layerCount,1))),this._renderTarget}_growAtlas(e){e<=this._layerCount||(this._layerCount=Math.min(e,16),this._releaseTarget())}set quality(e){e!==this._quality&&(this._quality=e,this._releaseTarget())}get quality(){return this._quality}beginFrame(e){this._view3d=e,this.quality=e.shadowQuality,this._frameCount++,e._shadowDataList.reset()}unload(){this._releaseAllShadows(),this._releaseTarget()}releaseShadow(e){e._gpuShadowData&&=(this._releaseShadowCascades(e._gpuShadowData,0),null)}_releaseShadowCascades(e,t){let n=e.cascades;if(!n||n.length<=t)return;let r=this._view3d?._pipes;for(let e=t;e<n.length;e++){let t=n[e];if(t&&(t.cameraData.destroy(),r))for(let e=0;e<r.length;e++)r[e].releasePass?.(t.uid)}n.length=t}_releaseAllShadows(){let e=this._view3d?.lights;if(e)for(let t=0;t<e.length;t++)this.releaseShadow(e[t]),e[t].refreshShadows()}_releaseTarget(){let e=this._renderTarget;if(!e)return;this._renderTarget=null,this.targetVersion++,this._view3d&&this._bindShadowSource(this._view3d,tt.source);let t=e.depthStencilTexture;e.destroy(),t.destroy()}_bindShadowSource(e,t){let{group:n,slot:r}=this._shadowMapBinding;n.getResource(r)!==t&&(n.setResource(t,r),e._invalidateBundleCaches())}setup(e){e.produce(this.shadowMapHandle),this._shadowMapBinding=e.globalTextureBindings.shadowMap}condition(e){let t=e.lights;for(let n=0;n<t.length;n++)if(t[n].canCastShadow)return this._hasCasters(e.view3d);return!1}_hasCasters(e){if(this._hasCastersFrame===this._frameCount)return this._hasCastersValue;this._hasCastersFrame=this._frameCount;let t=e._pipesByMode[this._drawOptions.mode],n=!1;for(let e=0;e<t.length&&!n;e++)n=t[e].hasDraws(this.bit);return this._hasCastersValue=n,n}prepare(e){let{view3d:t,lights:n}=e,r=t._pipesByMode[this._drawOptions.mode],i=this._drawOptions;for(let t=0;t<n.length;t++){let a=n[t];if(!ee(a))continue;let o=R(a);for(let t=0;t<o;t++){let n=this._cascadeSlot(a,t);if(n.needsRender){i.passUid=n.uid,i.cameraData=n.cameraData,i.cullFrustum=n.cameraData.frustum;for(let t=0;t<r.length;t++)r[t].prepare?.(i,e)}}}}getShadowGPUData(e){return e._gpuShadowData??={inverseLightMatrix:new I,lightProjectionMatrix:new I,targetVersion:this.targetVersion}}_cascadeSlot(t,n){let r=this.getShadowGPUData(t).cascades??=[];return r[n]??={uid:e(`passUid`),cameraData:new k,bias:0,biasScale:1,normalBias:0,mapSize:0,cascadeCount:0,splits:null,needsRender:!0}}_commitCascadeCamera(e,t,n,r){ei.getInverse(t),ei.extractPosition(ti);let i=e.cameraData;ni.set(r,r),i.set(ti,t,n,ni),i.frustum.setFromProjectionMatrix(i.viewProjection),n.elements[15]===1&&i.frustum.planesData.copyWithin(ai,ii,20)}updateLightShadowData(e,t){if(!e.canCastShadow)return;let n=t.camera,r=this.getShadowGPUData(e),{inverseLightMatrix:i,lightProjectionMatrix:a}=r;this._releaseShadowCascades(r,R(e));let o=r.targetVersion!==this.targetVersion,s=N[this._quality],c=e._shadowRefreshRequested,l=e.shadow.update,u=e.shadow.bias??oi;if(e.type===`spot`||e.shadow.cascades===void 0){let n=this._cascadeSlot(e,0),r=it(D(l,0),this._frameCount,c);if(!r){if(e.type===`spot`)y(e,i,a,this._applyZRangeFix),this._commitCascadeCamera(n,i,a,s),n.normalBias=e.shadow.normalBias??si;else{let r=e.shadow.bounds??this._resolveAutoShadowBounds(e,t,s);r!==void 0&&!r.isEmpty()&&(i.getInverse(e.worldTransform),n.biasScale=ar(r,i,a,s,this._applyZRangeFix),this._commitCascadeCamera(n,i,a,s),n.normalBias=this._resolveNormalBias(e,a,s))}}n.bias=u*n.biasScale,n.mapSize=s,n.cascadeCount=0,n.splits=null,n.needsRender=o||!r;return}e.shadow.bounds!==void 0&&P(`pixijs-3d-shadow-bounds-cascades`,di),i.getInverse(e.worldTransform);let d=R(e),f=e.shadow.lambda,p=Math.min(e.shadow.maxDistance??li,n.far),m=this._cascadeSlot(e,0),h=m.splits??=[];un(n.near,p,d,f,h),dn(n,i);for(let t=0;t<d;t++){let r=t===0?m:this._cascadeSlot(e,t),f=it(D(l,t),this._frameCount,c);f||(r.biasScale=nr(n,t===0?n.near:h[t-1],h[t],a,s,this._applyZRangeFix),this._commitCascadeCamera(r,i,a,s),r.normalBias=this._resolveNormalBias(e,a,s)),r.bias=u*r.biasScale,r.mapSize=s,r.cascadeCount=t===0&&d>1?d:0,t>0&&(r.splits=null),r.needsRender=o||!f}}_completeShadowUpdate(e){e._gpuShadowData&&(e._gpuShadowData.targetVersion=this.targetVersion),e._shadowRefreshRequested=!1}_resolveAutoShadowBounds(e,t,n){let r=this._countSceneCasters(t),i=e._autoShadowBounds;if(r>q&&e._autoShadowBoundsFrozen)return i??void 0;let a=this._ensureSceneCasterBounds(t);if(a.isEmpty())return i??void 0;let o=i??(e._autoShadowBounds=new L);return o.copyFrom(a),r<=q?e._autoShadowBoundsFrozen=!1:(e._autoShadowBoundsFrozen=!0,P(`pixijs-3d-shadow-autofit-cap`,`Shadow auto-fit: ${r} shadow casters is over the auto-measure cap (${q}), so the shadow box was fitted once and frozen. If casters move or spawn outside it, set shadow.bounds, enable shadow.cascades, or call light.fitShadowBounds() after changes.`)),this._warnIfShadowBoxLarge(o,n),o}_countSceneCasters(e){let t=e._pipesByMode[this._drawOptions.mode],n=0;for(let e=0;e<t.length;e++)n+=t[e].renderableCount?.(this.bit)??0;return n}_ensureSceneCasterBounds(e){if(this._sceneBoundsFrame===this._frameCount)return this._sceneCasterBounds;this._sceneBoundsFrame=this._frameCount;let t=this._sceneCasterBounds.makeEmpty(),n=e._pipesByMode[this._drawOptions.mode];for(let e=0;e<n.length;e++)n[e].renderableBounds?.(this.bit,t);return t}_warnIfShadowBoxLarge(e,t){if(e.isEmpty())return;let n=e.getSize(ri);Math.max(n.x,n.y,n.z)/t>ui&&P(`pixijs-3d-shadow-autofit-large`,ea)}_resolveNormalBias(e,t,n){return e.shadow.normalBias===void 0?ci*(2/(t.elements[0]*n)):e.shadow.normalBias}prepareShadow(e,t){let n=t._shadowDataList,r=this._claimShadowSlots(e,t,n.count);if(r===0)return;this._growAtlas(n.count+r),this.updateLightShadowData(e,t);let i=this.getShadowGPUData(e).cascades;for(let e=0;e<r;e++)n.add(i[e])}_claimShadowSlots(e,t,n){let r=e.canCastShadow&&this._hasCasters(t),i=R(e);return r&&n+i<=16?(e._shadowDataIndex=n,i):(r&&P(`pixijs-3d-shadow-budget`,ta),e._shadowDataIndex=-1,0)}destroy(){this._destroyed||(this._destroyed=!0,this._releaseAllShadows(),this._view3d=null,this._releaseTarget(),super.destroy())}},ra={name:`alphaOpaque`,gpu:{fragment:{end:`
  alpha = 1.0;
`}},gl:{fragment:{end:`
  alpha = 1.0;
`}}},ia={name:`camera`,bindings:{camera:{uCameraPosition:`vec3<f32>`,uViewMatrix:`mat4x4<f32>`,uProjectionMatrix:`mat4x4<f32>`,uViewProjectionMatrix:`mat4x4<f32>`,uPreviousViewProjectionMatrix:`mat4x4<f32>`,uViewportUVScale:`vec2<f32>`,uFrameSize:`vec2<f32>`,uNearFar:`vec2<f32>`,uLightTiles:`array<vec4<i32>, 36>`,uLightDepthMasks:`array<vec4<i32>, 8>`,uLightDepthPlane:`vec4<f32>`}}};function J(e,t,n,r){let i=`
fn decodeColor(c: vec3<f32>) -> vec3<f32> { return ${t.replace(`VEC3`,`vec3<f32>`)}; }
fn inputTint(linearTint: vec4<f32>, displayTint: vec4<f32>) -> vec4<f32> { return ${n}Tint; }
fn inputExposure(linearExposure: f32, displayExposure: f32) -> f32 { return ${n}Exposure; }
fn decodeFrame(c: vec3<f32>) -> vec3<f32> { return ${r.replace(`VEC3`,`vec3<f32>`)}; }
`,a=`
vec3 decodeColor(vec3 c) { return ${t.replace(`VEC3`,`vec3`)}; }
vec4 inputTint(vec4 linearTint, vec4 displayTint) { return ${n}Tint; }
float inputExposure(float linearExposure, float displayExposure) { return ${n}Exposure; }
vec3 decodeFrame(vec3 c) { return ${r.replace(`VEC3`,`vec3`)}; }
`;return{name:e,gpu:{header:i},gl:{header:a}}}var aa=J(`colorSpaceLinear`,`pow(c, VEC3(2.2))`,`linear`,`pow(c, VEC3(2.2))`),oa=J(`colorSpaceLinearFrames`,`pow(c, VEC3(2.2))`,`linear`,`c`),sa=J(`colorSpaceDisplay`,`c`,`display`,`c`);function ca(e,t,n){if(!t)return oa;let r=e._skipsToneCurve||t===ie;return e.colorSpace===`display`&&!e.lit&&r&&!n?sa:aa}var la={name:`doubleSidedNormal`,gpu:{fragment:{material:`
  normal = select(-normal, normal, input.frontFacing);
`}},gl:{fragment:{material:`
  if (!gl_FrontFacing) {
    normal = -normal;
  }
`}}},ua={name:`flatShading`,gpu:{fragment:{material:`
  let flatNormal = normalize(cross(dpdx(input.vPosition), dpdy(input.vPosition)));
  normal = select(-flatNormal, flatNormal, dot(flatNormal, normal) >= 0.0);
`}},gl:{fragment:{material:`
  vec3 flatNormal = normalize(cross(dFdx(vPosition), dFdy(vPosition)));
  normal = dot(flatNormal, normal) >= 0.0 ? flatNormal : -flatNormal;
`}}},da={name:`normal`,level:`shape`,attributes:{aNormal:`float32x3`},gpu:{vertex:{input:`normal = input.aNormal;`}},gl:{vertex:{input:`normal = aNormal;`}}},eo={name:`normalMapping`,requires:[j],gpu:{fragment:{material:`
  let normalMapSample = sampleNormal(normalUV).rgb;
  var tangentNormal = normalMapSample * 2.0 - 1.0;
  tangentNormal = vec3<f32>(tangentNormal.xy * material.normalScale, tangentNormal.z);
  let tbnMatrix = calculateTBN(normal, input.vPosition, normalUV);
  normal = normalize(tbnMatrix * tangentNormal);
`}},gl:{fragment:{material:`
  {
  vec3 normalMapSample = sampleNormal(normalUV).rgb;
  vec3 tangentNormal = normalMapSample * 2.0 - 1.0;
  tangentNormal.xy *= material.normalScale;
  mat3 tbnMatrix = calculateTBN(normal, vPosition, normalUV);
  normal = normalize(tbnMatrix * tangentNormal);
  }
`}}},to={name:`no-shadow`,gpu:{header:`
    fn calculateShadow(
      shadowDataIndex: f32,
      cascadeCount: f32,
      worldPos: vec3<f32>,
      normal: vec3<f32>,
      NdotL: f32
    ) -> f32 {
      return 1.0;
    }
    `},gl:{header:`
    float calculateShadow(
      Light light,
      vec3 worldPos,
      vec3 normal,
      float NdotL
    ) {
      return 1.0;
    }
    `}},no=Object.create(null);function ro(e){let t=no[e];if(t)return t;if(u(e).size<3)throw Error(`[positionBit] aPosition needs three components, got ${e}`);let n=e===`float32x3`?`aPosition`:`aPosition.xyz`,r={name:`position:${e}`,attributes:{aPosition:e},gpu:{vertex:{input:`position = vec4<f32>(vec3<f32>(input.${n}), 1.0);`}},gl:{vertex:{input:`position = vec4(vec3(${n}), 1.0);`}}};return no[e]=r,r}var io={transform:`mat4x4<f32>`,bonePitIndex:`u32`,materialIndex:`u32`,geometryDataIndex:`u32`,visibility:`u32`,morphWeightIndex:`u32`},ao={boundsCenter:`vec3<f32>`,boundsRadius:`f32`,morphDeltaBase:`u32`,morphTargetCount:`u32`,baseVertex:`u32`,_pad:`u32`},oo={id:`u32`},so={rows:`mat3x4<f32>`},co={position:`vec3<f32>`,kind:`f32`,color:`vec3<f32>`,rangeSq:`f32`,direction:`vec3<f32>`,coneCos:`f32`,innerConeCos:`f32`,shadowDataIndex:`f32`,cascadeCount:`f32`,radiusPow4:`f32`},lo={position:`vec3<f32>`,type:`f32`,color:`vec3<f32>`,rangeSq:`f32`,direction:`vec3<f32>`,coneCos:`f32`,innerConeCos:`f32`,shadowDataIndex:`f32`,radiusPow4:`f32`},uo={lightSpaceMatrix:`mat4x4<f32>`,shadowParams:`vec4<f32>`,cascadeSplits:`vec4<f32>`},es={name:`shadowDepthClamp`,gpu:{vertex:{end:`
  clipPosition.z = select(clipPosition.z, max(clipPosition.z, 0.0), camera.uProjectionMatrix[3][3] == 1.0);`}},gl:{vertex:{end:`
  gl_Position.z = uProjectionMatrix[3][3] == 1.0 ? max(gl_Position.z, -1.0) : gl_Position.z;`}}},ts={hard:[[0,0]],pcf:[[-1,-1],[1,-1],[-1,1],[1,1]],"pcf-high":[[-2,-2],[0,-2],[2,-2],[-2,0],[0,0],[2,0],[-2,2],[0,2],[2,2]]},ns={name:`tangentNormalMapping`,attributes:{aTangent:`float32x4`},interStage:{vTangent:`vec3<f32>`,vBitangent:`vec3<f32>`},gpu:{vertex:{input:`
    tangent = input.aTangent.xyz;
  `,end:`
  let worldTangent = normalize(modelMatrix3 * tangent);
  let worldBitangent = cross(worldNormal, worldTangent) * input.aTangent.w;
  output.vTangent = worldTangent;
  output.vBitangent = worldBitangent;
`},fragment:{material:`
  let normalMapSample = sampleNormal(normalUV).rgb;
  var tangentNormal = normalMapSample * 2.0 - 1.0;
  tangentNormal = vec3<f32>(tangentNormal.xy * material.normalScale, tangentNormal.z);
  let tbnMatrix = mat3x3<f32>(
    normalize(input.vTangent),
    normalize(input.vBitangent),
    normal
  );
  normal = normalize(tbnMatrix * tangentNormal);
`}},gl:{vertex:{input:`
    tangent = aTangent.xyz;
  `,end:`
  vec3 worldTangent = normalize(modelMatrix3 * tangent);
  vec3 worldBitangent = cross(worldNormal, worldTangent) * aTangent.w;
  vTangent = worldTangent;
  vBitangent = worldBitangent;
`},fragment:{material:`
  vec3 normalMapSample = sampleNormal(normalUV).rgb;
  vec3 tangentNormal = normalMapSample * 2.0 - 1.0;
  tangentNormal.xy *= material.normalScale;
  mat3 tbnMatrix = mat3(
    normalize(vTangent),
    normalize(vBitangent),
    normal
  );
  normal = normalize(tbnMatrix * tangentNormal);
`}}},rs=Object.create(null),is=Object.create(null);function as(e){return rs[e]??={name:`uvs:${e}`,level:`shape`,attributes:{aUV:e},gpu:{vertex:{input:`uv = vec2<f32>(input.aUV);`}},gl:{vertex:{input:`uv = vec2(aUV);`}}}}function os(e){return is[e]??={name:`uvs1:${e}`,level:`shape`,attributes:{aUV1:e},interStage:{vUV1:`vec2<f32>`},gpu:{vertex:{end:`output.vUV1 = vec2<f32>(input.aUV1);`}},gl:{vertex:{end:`vUV1 = vec2(aUV1);`}}}}var ss={name:`vertexColor`,level:`cutout`,attributes:{aColor:`float32x4`},interStage:{vColor:`vec4<f32>`},gpu:{vertex:{end:`output.vColor = input.aColor;`},fragment:{material:`albedo *= input.vColor.rgb;
  alpha *= input.vColor.a;`}},gl:{vertex:{end:`vColor = aColor;`},fragment:{material:`albedo *= vColor.rgb;
  alpha *= vColor.a;`}}};function cs(e,t,n){let r={};for(let i of e){let e=i[t]?.[n];if(e)for(let[t,n]of Object.entries(e))n&&(r[t]??=[],r[t].push(n))}return r}var ls=/\{\{(.*?)\}\}/g,us=8;function ds(e,t){let n=e;for(let e=0;e<us;e++){let e=n.replace(ls,(e,n)=>{let r=t[n];return r?r.join(`
`):``});if(e===n)break;n=e}let r=n.match(ls);if(r){let e=[...new Set(r)].join(`, `);throw Error(`[fillTemplateSlots] Slot markers still present after ${us} substitution passes: ${e}. A slot's code reintroduces its own marker (directly or via another slot) — break the cycle.`)}return n}var ec=/\{\{(.*?)\}\}/g,tc=new Map;function nc(e){let t=tc.get(e);return t||(t=new Set(Object.keys(function(e){let t={};return(e.match(ec)?.map(e=>e.replace(/[{()}]/g,``))??[]).forEach(e=>{t[e]=[]}),t}(e))),tc.set(e,t)),t}function rc(e){for(let t=0;t<e.length;t++)if(e[t].bindings?.instance)return!0;return!1}function ic(e){return`vInstance_${e}`}var ac=/\binstance\b(?:\s*\.\s*([A-Za-z]\w*))?/g,oc=/\/\/[^\n]*|\/\*[\s\S]*?\*\//g;function sc(e,t,n,r,i){for(let a of e){let e=a[t]?.[n];if(e)for(let t in e){let n=e[t];if(n)for(let e of n.replace(oc,``).matchAll(ac))if(e[1]===void 0)for(let e in r)i.add(e);else e[1]in r&&i.add(e[1])}}}function cc(e){let t=e.find(e=>e.bindings?.instance);if(t)throw Error(`[instanceData] Bit "${t.name}" reads instance data, which only the mesh pipe provides. Draw it as a BatchedMesh3D slot and declare the fields in the batch's instanceData option.`)}function lc(e,t,n,r){if(!n){let t=e.find(e=>e.bindings?.instance);throw Error(`[instanceData] Bit "${t?.name}" reads instance data, but the mesh it draws has none. Draw it as a BatchedMesh3D slot and declare the fields in the batch's instanceData option.`)}let i={};for(let t of e){let e=t.bindings?.instance;if(e)for(let{name:r,spec:a}of O(e,`instance`)){let e=b(a),o=n.struct[r];if(o!==e)throw Error(`[instanceData] Bit "${t.name}" reads instance.${r} as ${e}, but the batch `+(o?`declares it as ${o}.`:`has no such field. Its instanceData is: ${n.key}.`));i[r]=o}}let a=new Set;sc(e,t,`fragment`,i,a);let o=new Set(a);sc(e,t,`vertex`,i,o);let s={layout:n,loaded:o,varyings:[...a]};return uc(r,t,s),s}function uc(e,t,n){let r=n.varyings.length>0,i=(t===`gpu`?e.gpu:e.gl?.vertex)??``,a=null;if(t===`gpu`?i.includes(`{{vertexStoreAccess}}`)?r&&!e.gpu.includes(`{{fragmentStoreAccess}}`)&&(a=`{{fragmentStoreAccess}} in its template`):a=`{{vertexStoreAccess}} in its template`:i.includes(`{{storeAccess}}`)?r&&!e.gl.fragment.includes(`{{storeAccess}}`)&&(a=`{{storeAccess}} in its fragment source`):a=`{{storeAccess}} in its vertex source`,a)throw Error(`[instanceData] A bit reads instance data, but the shader has no ${a}. Add the slot where the draw's store row is in scope, or use the material's own template.`)}var dc={preCompile(e){let t=e.data.structs;t?.Material&&(t.Material=te(e.bits))}};function el(e){return e.includes(`u32`)?`u32`:e.includes(`i32`)?`i32`:`f32`}function tl(e,t){let n=M(e),r=new Map;for(let e of n.elements){if(t&&!t.has(e.name))continue;let n=e.offset/4,i=Math.floor(n/4),a=n%4,o=e.components===4?``:`.${`xyzw`.slice(a,a+e.components)}`,s=r.get(i);s||r.set(i,s=[]),s.push({name:e.name,type:e.type,scalar:el(e.type),swizzle:o})}return r}function nl(e,t,n){let r=n;if(!r?.type)throw Error(`[ShaderBit:${e}] overrideDefs.${t} missing 'type'.`);let i=Object.prototype.hasOwnProperty.call(r,`default`),a=r.required===!0;if(i&&a)throw Error(`[ShaderBit:${e}] overrideDefs.${t} cannot specify both 'default' and 'required: true'.`);if(!i&&!a)throw Error(`[ShaderBit:${e}] overrideDefs.${t} must specify either 'default' or 'required: true'.`);if(a)return{type:r.type,required:!0};if(typeof r.default!=`number`||!Number.isFinite(r.default))throw Error(`[ShaderBit:${e}] overrideDefs.${t}.default must be a finite number.`);return{type:r.type,default:r.default,required:!1}}function rl(e){let t=Object.create(null);for(let n of e)if(n.overrideDefs)for(let[e,r]of Object.entries(n.overrideDefs)){let i=nl(n.name,e,r),a=t[e];if(a&&(a.type!==i.type||a.required!==i.required||!a.required&&a.default!==i.default))throw Error(`[ShaderBit overrides] Duplicate override '${e}' has conflicting definitions.
Existing: ${JSON.stringify(a)}
New (from '${n.name}'): ${JSON.stringify(i)}`);t[e]=a??i}return t}function il(e,t){let n={},r=le(t);for(let t=0;t<r.length;t++){let i=r[t].overrideDefs;if(i)for(let t in i)t in e&&(n[t]=e[t])}return n}function al(e,t){return e===`u32`?`${Math.trunc(t)}u`:e===`i32`?`${Math.trunc(t)}`:Number.isInteger(t)?`${t}.0`:`${t}`}function ol(e){let t=[];for(let n of Object.keys(e).sort()){let r=e[n];if(r.required)t.push(`override ${n}: ${r.type};`);else{let e=al(r.type,r.default);t.push(`override ${n}: ${r.type} = ${e};`)}}return t.length?t.join(`
`):``}function sl(e,t){return e===`u32`||e===`i32`?`${Math.trunc(t)}`:Number.isInteger(t)?`${t}.0`:`${t}`}function cl(e,t){let n=[];for(let r of Object.keys(e).sort()){let i=e[r],a=t[r],o=a!==void 0;if(i.required&&!o)throw Error(`[glslOverrides] required override '${r}' has no value supplied via descriptor.overrides.`);let s=o?a:i.default;n.push(`#define ${r} ${sl(i.type,s)}`)}return n.length?n.join(`
`):``}function ll(e,t){for(let n of t)n.collectData?.(e);for(let n of t)n.preCompile?.(e);let n={};for(let r of t){let t=r.injectCode?.(e);if(t)for(let[e,r]of Object.entries(t))r&&/\S/.test(r)&&(n[e]??=[],n[e].push(r))}return ds(e.templateString,n)}var ul={shape:0,cutout:1,color:2};function dl(e,t){return ul[e.level??`color`]<=ul[t]}function eu(e){let{camera:t}=e;if(t._view3d!==e)throw Error(`Camera3D is no longer in the View3D scene graph. Don't remove an assigned camera from its parent without reassigning view3d.camera.`);if(t.renderTexture)throw Error(`The View3D's own camera draws the view, not a texture. Put the render texture on a second camera and draw from it with a pass that names that camera.`);if(!t.visible||t._worldVisible===0)throw Error(`Camera3D is hidden (visible=false or an ancestor is hidden). Cannot render with a hidden camera.`)}var tu=class{_renderer;_managedViews;constructor(e){this._renderer=e,this._managedViews=new ct({renderer:e,type:`renderable`,name:`view3d`}),z.on(`evict`,this._releasePooledTextures),e.runners.contextChange.add(this)}_releasePooledTextures=()=>{let e=this._managedViews.items;for(let t in e){let n=e[t];n&&n._releasePooledTextures()}};contextChange(){let e=Object.values(this._managedViews.items);for(let t=0;t<e.length;t++)e[t]?.unload()}track(e){this._managedViews.add(e)}destroy(){z.off(`evict`,this._releasePooledTextures),this._renderer.runners.contextChange.remove(this);let e=Object.values(this._managedViews.items);for(let t=0;t<e.length;t++)e[t]?.unload();this._managedViews.destroy()}},nu=1024,ru=2048,iu=class{uid=e(`geometryAtlas`);attributeKey;vertexStride=0;_vertexBuffer;_indexBuffer;_retiredBuffers=[];_retiredGeometries=[];_vertexCount=0;_indexCount=0;_deadVertexCount=0;_deadIndexCount=0;_liveAllocations=[];_vertexDirtyMin=1/0;_vertexDirtyMax=-1/0;_indexDirtyMin=1/0;_indexDirtyMax=-1/0;_bufferVersion=0;geometry;_attributeInfo;rebaseIndices;constructor(e){let{referenceGeometry:t,initialVertexCapacity:n=nu,initialIndexCapacity:r=ru,rebaseIndices:i=!1}=e;this.rebaseIndices=i,this.attributeKey=t.attributeKey;let a=t.attributes,o=Object.keys(a).sort();if(!o.some(e=>!a[e].instance))throw Error(`GeometryAtlas: reference geometry has no vertex attributes`);let s=0;this._attributeInfo=[];for(let e of o){let t=a[e];if(t.instance)continue;let n=t.format,r=u(n).stride;s=_(s);let i=s;s+=r,this._attributeInfo.push({name:e,format:n,offset:i,byteSize:r})}this.vertexStride=_(s),this._vertexBuffer=new w({data:new Uint8Array(n*this.vertexStride),usage:d.VERTEX|d.COPY_DST,label:`GeometryAtlas-vertex`,shrinkToFit:!1}),this._indexBuffer=new w({data:new Uint32Array(r),usage:d.INDEX|d.COPY_DST,label:`GeometryAtlas-index`,shrinkToFit:!1}),this.geometry=this._buildMergedGeometry()}add(e){let t=e._geometryAtlasAllocation;if(t&&t.atlas===this)return t;for(let t in e.attributes)if(e.attributes[t].instance)throw Error(`GeometryAtlas: Cannot add geometry with instance attribute "${t}". The Atlas is for merging vertex data only; instance data would be lost.`);if(e.attributeKey!==this.attributeKey)throw Error(`GeometryAtlas: attribute structure mismatch. Expected "${this.attributeKey}", got "${e.attributeKey}"`);let n=e.vertexCount,r=e.indexBuffer.data,i=r.length,a=this._vertexBuffer.data.byteLength/this.vertexStride,o=this._indexBuffer.data.length,s=this._vertexCount+n>a,c=this._indexCount+i>o;if(s||c){let e=this._vertexCount-this._deadVertexCount,t=this._indexCount-this._deadIndexCount,r=e+n<=a,s=t+i<=o;r&&s?this.defragment():((this._deadVertexCount>0||this._deadIndexCount>0)&&this.defragment(),this._ensureVertexCapacity(this._vertexCount+n),this._ensureIndexCapacity(this._indexCount+i))}let l=this._vertexCount,u=this._indexCount;this._vertexCount+=n,this._indexCount+=i;let d=this._vertexBuffer.data,f=this._indexBuffer.data,p=this.vertexStride,m=l*p,h=n*p;if(this._matchesAtlasLayout(e)){let t=e.attributes[this._attributeInfo[0].name].buffer.data;d.set(new Uint8Array(t.buffer,t.byteOffset,h),m)}else{let t=new Uint32Array(d.buffer);for(let{name:r,offset:i,byteSize:a}of this._attributeInfo){let o=e.attributes[r],s=o.buffer.data,c=o.stride??a,l=o.offset??0;if((s.byteOffset|l|c|a)&3){let e=new Uint8Array(s.buffer,s.byteOffset,s.byteLength),t=l,r=m+i;for(let i=0;i<n;i++){for(let n=0;n<a;n++)d[r+n]=e[t+n];t+=c,r+=p}}else{let e=new Uint32Array(s.buffer,s.byteOffset,s.byteLength>>2),r=c>>2,o=p>>2,u=l>>2,d=m+i>>2;for(let i=0;i<n;i++)t[d]=e[u],a>4&&(t[d+1]=e[u+1]),a>8&&(t[d+2]=e[u+2]),a>12&&(t[d+3]=e[u+3]),u+=r,d+=o}}}if(this._markVertexDirty(m,m+h),this.rebaseIndices)for(let e=0;e<i;e++)f[u+e]=r[e]+l;else f.set(r,u);this._markIndexDirty(u,u+i);let g={atlas:this,baseVertex:l,firstIndex:u,indexCount:i,vertexCount:n};return e._geometryAtlasAllocation=g,e._atlasVacated=!1,this._liveAllocations.push(g),g}remove(e){let t=e._geometryAtlasAllocation;if(!t||(e._geometryAtlasAllocation=null,e._atlasVacated=!0,this._vertexBuffer===null))return;this._deadVertexCount+=t.vertexCount,this._deadIndexCount+=t.indexCount;let n=this._liveAllocations.indexOf(t);n!==-1&&this._liveAllocations.splice(n,1)}update(){if(this._vertexDirtyMin<this._vertexDirtyMax){let e=this._vertexDirtyMax-this._vertexDirtyMin;this._vertexBuffer.update(e,this._vertexDirtyMin),this._vertexDirtyMin=1/0,this._vertexDirtyMax=-1/0}if(this._indexDirtyMin<this._indexDirtyMax){let e=this._indexDirtyMin*4,t=(this._indexDirtyMax-this._indexDirtyMin)*4;this._indexBuffer.update(t,e),this._indexDirtyMin=1/0,this._indexDirtyMax=-1/0}}_matchesAtlasLayout(e){let t=e.attributes,n=t[this._attributeInfo[0].name].buffer;for(let e of this._attributeInfo){let r=t[e.name];if(r.buffer!==n||r.stride!==this.vertexStride||(r.offset??0)!==e.offset)return!1}return!0}_buildMergedGeometry(){let e=new p;for(let{name:t,format:n,offset:r}of this._attributeInfo)e.addAttribute(t,{buffer:this._vertexBuffer,format:n,stride:this.vertexStride,offset:r});return e.addIndex(this._indexBuffer),e}_markVertexDirty(e,t){e<this._vertexDirtyMin&&(this._vertexDirtyMin=e),t>this._vertexDirtyMax&&(this._vertexDirtyMax=t)}_markIndexDirty(e,t){e<this._indexDirtyMin&&(this._indexDirtyMin=e),t>this._indexDirtyMax&&(this._indexDirtyMax=t)}_retireCurrentGeometry(){this.geometry&&(this.geometry.indexBuffer=null,this._retiredGeometries.push(this.geometry))}_ensureVertexCapacity(e){let t=this._vertexBuffer.data,n=t.byteLength/this.vertexStride;if(e<=n)return;for(;n<e;)n*=2;let r=new Uint8Array(n*this.vertexStride);r.set(t),this._retiredBuffers.push(this._vertexBuffer),this._vertexBuffer=new w({data:r,usage:d.VERTEX|d.COPY_DST,label:`GeometryAtlas-vertex`,shrinkToFit:!1}),this._markVertexDirty(0,this._vertexCount*this.vertexStride),this._retireCurrentGeometry(),this.geometry=this._buildMergedGeometry(),this._bufferVersion++}_ensureIndexCapacity(e){let t=this._indexBuffer.data,n=t.length;if(e<=n)return;for(;n<e;)n*=2;let r=new Uint32Array(n);r.set(t),this._retiredBuffers.push(this._indexBuffer),this._indexBuffer=new w({data:r,usage:d.INDEX|d.COPY_DST,label:`GeometryAtlas-index`,shrinkToFit:!1}),this._markIndexDirty(0,this._indexCount),this._retireCurrentGeometry(),this.geometry=this._buildMergedGeometry(),this._bufferVersion++}destroy(){if(this._vertexBuffer!==null){this.geometry&&(this.geometry.indexBuffer=null),this.geometry?.destroy(!1),this.geometry=null,this._vertexBuffer.destroy(),this._indexBuffer.destroy();for(let e=0;e<this._retiredGeometries.length;e++)this._retiredGeometries[e].destroy(!1);this._retiredGeometries=null;for(let e=0;e<this._retiredBuffers.length;e++)this._retiredBuffers[e].destroy();this._retiredBuffers=null,this._vertexBuffer=null,this._indexBuffer=null,this._liveAllocations=null}}defragment(){if(this._deadVertexCount===0&&this._deadIndexCount===0)return;let e=this.vertexStride,t=this._vertexBuffer.data,n=this._indexBuffer.data,r=0,i=0,a=this.rebaseIndices;for(let o of this._liveAllocations){let s=o.baseVertex;if(s!==r){let n=s*e,i=r*e,a=o.vertexCount*e;t.copyWithin(i,n,n+a),o.baseVertex=r}if(r+=o.vertexCount,o.firstIndex!==i&&(n.copyWithin(i,o.firstIndex,o.firstIndex+o.indexCount),o.firstIndex=i),a&&s!==o.baseVertex){let e=o.baseVertex-s;for(let t=0;t<o.indexCount;t++)n[o.firstIndex+t]+=e}i+=o.indexCount}this._markVertexDirty(0,r*e),this._markIndexDirty(0,i),this._vertexCount=r,this._indexCount=i,this._deadVertexCount=0,this._deadIndexCount=0,this._bufferVersion++}},au=Object.create(null),ou=class e{_atlases=Object.create(null);_rebaseIndices;_bufferVersion=0;constructor(e){this._rebaseIndices=e.rebaseIndices}static from(t){let n=t.rebaseIndices?`rebased`:`geometryLocal`,r=au[n];return r||(r=new e(t),au[n]=r,a.register(r)),r}get bufferVersion(){return this._bufferVersion}allocate(e){let t=e.attributeKey,n=this._atlases[t],r=e._geometryAtlasAllocation;if(r&&r.atlas===n)return r;n||(n=new iu({referenceGeometry:e,rebaseIndices:this._rebaseIndices}),this._atlases[t]=n);let i=n._bufferVersion,a=n.add(e);return n._bufferVersion!==i&&this._bufferVersion++,a}update(){for(let e in this._atlases)this._atlases[e].update()}clear(){for(let e in this._atlases)this._atlases[e].destroy();this._atlases=Object.create(null)}},Y=0,X=new ArrayBuffer(0),Z=new Float32Array(X),Q=new Uint32Array(X),$=new Int32Array;function su(e){e<=Y||(Y=Math.max(256,e+(e>>1)),X=new ArrayBuffer(Y*4),Z=new Float32Array(X),Q=new Uint32Array(X),$=new Int32Array(Y))}function cu(e,t,n){let r=e.beginForcedSort();if(!r)return;let i=e.count;su(i);let a=n.x,o=n.y,s=n.z,c=e.items,l=Z,u=c[r[0]],d=u.renderOrder,f=u._storeIndex*24,p=t[f+12]-a,m=t[f+13]-o,h=t[f+14]-s;l[0]=p*p+m*m+h*h;let g=1;for(;g<i;g++){let e=c[r[g]];if(e.renderOrder!==d)break;f=e._storeIndex*24,p=t[f+12]-a,m=t[f+13]-o,h=t[f+14]-s,l[g]=p*p+m*m+h*h}if(g===i){e.finishForcedSort(l,Q,$,d,d);return}let _=$;_.fill(d,0,g);let v=d,y=d;for(;g<i;g++){let e=c[r[g]],n=e.renderOrder;_[g]=n,n<v&&(v=n),n>y&&(y=n),f=e._storeIndex*24,p=t[f+12]-a,m=t[f+13]-o,h=t[f+14]-s,l[g]=p*p+m*m+h*h}e.finishForcedSort(l,Q,_,v,y)}function lu(e,t,n,r){let i=e.beginForcedSort();if(!i)return;let a=e.count;su(a);let o=r.elements,s=o[0],c=o[1],l=o[2],u=o[4],d=o[5],f=o[6],p=o[8],m=o[9],h=o[10],g=o[12]-t.x,_=o[13]-t.y,v=o[14]-t.z,y=e.items,b=Z,x=y[i[0]],S=x.renderOrder,C=x._storeIndex*24,w=n[C+12],T=n[C+13],E=n[C+14],D=s*w+u*T+p*E+g,O=c*w+d*T+m*E+_,k=l*w+f*T+h*E+v;b[0]=D*D+O*O+k*k;let A=1;for(;A<a;A++){let e=y[i[A]];if(e.renderOrder!==S)break;C=e._storeIndex*24,w=n[C+12],T=n[C+13],E=n[C+14],D=s*w+u*T+p*E+g,O=c*w+d*T+m*E+_,k=l*w+f*T+h*E+v,b[A]=D*D+O*O+k*k}if(A===a){e.finishForcedSort(b,Q,$,S,S);return}let j=$;j.fill(S,0,A);let M=S,N=S;for(;A<a;A++){let e=y[i[A]],t=e.renderOrder;j[A]=t,t<M&&(M=t),t>N&&(N=t),C=e._storeIndex*24,w=n[C+12],T=n[C+13],E=n[C+14],D=s*w+u*T+p*E+g,O=c*w+d*T+m*E+_,k=l*w+f*T+h*E+v,b[A]=D*D+O*O+k*k}e.finishForcedSort(b,Q,j,M,N)}var uu=(e,t,n,r,i)=>{let{center:a,radius:o}=e.boundsSphere;if(t[i]=a.x,t[i+1]=a.y,t[i+2]=a.z,t[i+3]=e.dynamic?-1:o+e._morphBoundsExpansion,e.morphTargetCount>0){let t=e._morphDeltaBase>=0;n[i+4]=t?e._morphDeltaBase:0,n[i+5]=t?e.morphTargetCount:0,n[i+6]=t&&e._geometryAtlasAllocation?.baseVertex||0}},du=class extends oe{constructor(e=100){super({stride:8,indexKey:`_geometryDataIndex`,copier:uu,initialSize:e})}set(e){let t=e._geometryDataStore;if(t===this){if(e._geometryDataIndex>=0&&e.morphTargetCount===0)return e._geometryDataIndex}else t?.remove(e),e._geometryDataStore=this;return super.set(e)}},ed=4,td=class{data;_buffer=null;_bufferResource=null;bufferVersion=0;_deltaCursor=0;_deltaCapacity=0;_weightCursor=0;_freeSlots=new Map;_freeDeltaBlocks=new Map;_minDirty=1/0;_maxDirty=-1/0;_retiredBuffers=[];_texture=null;_textureSource=null;constructor(e={}){this._deltaCapacity=e.deltaCapacity??4096;let t=rd(this._deltaCapacity,e.weightCapacity??1024);this.data=new Float32Array(this._deltaCapacity+t)}get buffer(){return this._buffer??=new w({data:this.data,usage:d.STORAGE|d.COPY_DST|d.COPY_SRC,label:`MorphStoreBuffer`,shrinkToFit:!1})}get bufferResource(){return this._bufferResource??=new ut({buffer:this.buffer})}get texture(){return this._texture||this._initTexture()}uploadDeltas(e){let n=e._morphStore;if(n===this)return;if(n){n.freeDeltas(e),t(`MorphStoreBuffer: geometry #${e.uid} was packed by another renderer and draws unmorphed here`);return}let r=e._morphTargets;if(!r||r.length===0)return;let i=e.hasMorphNormals,a=i?8:ed,o=r.length,s=r[0].positions.length/3,c=s*o*a,l=this._freeDeltaBlocks.get(c),u;l&&l.length>0?u=l.pop():((u=this._deltaCursor)+c>this._deltaCapacity&&this._growArena(u+c),this._deltaCursor+=c);let d=new Float64Array(o),f=this.data;for(let e=0;e<s;e++){let t=e*3;for(let n=0;n<o;n++){let s=u+(e*o+n)*a,c=r[n].positions,l=c[t],p=c[t+1],m=c[t+2];f[s]=l,f[s+1]=p,f[s+2]=m,f[s+3]=0;let h=l*l+p*p+m*m;if(h>d[n]&&(d[n]=h),i){let e=r[n].normals;f[s+4]=e[t],f[s+5]=e[t+1],f[s+6]=e[t+2],f[s+7]=0}}}let p=0;for(let e=0;e<o;e++)p+=Math.sqrt(d[e]);e._morphBoundsExpansion=p,e._morphDeltaBase=u,e._morphDeltaFloats=c,e._morphStore=this,e._morphTargets=null,this._markDirty(u,u+c-1)}freeDeltas(e){let t=e._morphDeltaBase;if(t<0)return;let n=e._morphDeltaFloats;e._morphDeltaBase=-1,e._morphDeltaFloats=0,e._morphStore=null,this.data&&nd(this._freeDeltaBlocks,n,t)}sync(e){for(let t=0;t<e.length;t++)this.uploadDeltas(e[t].geometry);let t=this._deltaCapacity;for(let n=0;n<e.length;n++){let r=e[n],i=r._morph;i._store!==this&&(i._store?.freeSlot(i),this.allocSlot(i));let a=t+i._slot;i._weightIndex!==a&&(i._weightIndex=a,r._markStoreDirty()),this.writeWeights(i)}this.update()}allocSlot(e){let t=1;for(;t<e.weights.length;)t<<=1;let n=this._freeSlots.get(t),r;n&&n.length>0?r=n.pop():(r=this._weightCursor,this._deltaCapacity+r+t>this.data.length&&this._growWeights(r+t),this._weightCursor+=t),e._slot=r,e._slotSize=t,e._store=this}freeSlot(e){let t=e._slot;if(t<0)return;let n=e._slotSize;e._slot=-1,e._slotSize=0,e._store=null,this.data&&nd(this._freeSlots,n,t)}writeWeights(e){let t=e.weights,n=this.data,r=this._deltaCapacity+e._slot,i=Math.min(t.length,e._slotSize),a=!1;for(let e=0;e<i;e++){let i=t[e];n[r+e]!==i&&(n[r+e]=i,a=!0)}a&&this._markDirty(r,r+i-1)}update(){this._minDirty>this._maxDirty||(this._buffer?.update((this._maxDirty-this._minDirty+1)*4,this._minDirty*4),this._textureSource&&F(this._textureSource,this._minDirty,this._maxDirty+1),this._minDirty=1/0,this._maxDirty=-1/0)}_freeRetired(){for(let e=0;e<this._retiredBuffers.length;e++)this._retiredBuffers[e].destroy();this._retiredBuffers.length=0}destroy(){this.data&&(this._bufferResource?.destroy(!1),this._buffer?.destroy(),this._freeRetired(),this._texture?.destroy(!0),this._texture=null,this._textureSource=null,this.data=null,this._buffer=null,this._bufferResource=null)}_markDirty(e,t){e<this._minDirty&&(this._minDirty=e),t>this._maxDirty&&(this._maxDirty=t)}_growArena(e){let t=this._deltaCapacity;for(;t<e;)t*=2;this._reallocate(t,this.data.length-this._deltaCapacity)}_growWeights(e){let t=this.data.length-this._deltaCapacity;for(;t<e;)t*=2;this._reallocate(this._deltaCapacity,t)}_reallocate(e,t){t=rd(e,t);let n=new Float32Array(e+t);if(n.set(this.data.subarray(0,this._deltaCursor),0),n.set(this.data.subarray(this._deltaCapacity,this._deltaCapacity+this._weightCursor),e),this.data=n,this._deltaCapacity=e,this._buffer&&(this._retiredBuffers.push(this._buffer),this._buffer=null,this._bufferResource=null),this.bufferVersion++,this._textureSource){let{width:e,height:t}=re(this.data.length);this._textureSource.resource=this.data,(this._textureSource.width!==e||this._textureSource.height!==t)&&this._textureSource.resize(e,t),this._textureSource.update()}}_initTexture(){let{width:e,height:t}=re(this.data.length);return this._textureSource=new i({resource:this.data,width:e,height:t,format:`rgba32float`,scaleMode:`nearest`,alphaMode:`no-premultiply-alpha`}),this._texture=new n({source:this._textureSource}),this._texture}};function nd(e,t,n){let r=e.get(t);r||(r=[],e.set(t,r)),r.push(n)}function rd(e,t){let n=e+t;return t+(E(n)-n)}var id=(()=>{let e=new h;return e._worldVisible=1,e})();function ad(e){let t=e._childrenToUpdate,n=e._updateTick++;for(let r in t){let i=Number(r),a=t[r],o=a.list,s=a.index;for(let t=0;t<s;t++){let r=o[t];r._view3d===e&&r._relativeSceneDepth===i&&od(r,r.parent??id,n,!1,!1)}st(o,s),a.index=0}}function od(e,t,n,r,i){if(n===e._updateTick)return;e._updateTick=n,e.didChange=!1,r||=e._worldTransformDirty,(i||=e._worldVisibleDirty)&&(e._worldVisible=t._worldVisible*e._visible,e._storeWorldVisible()),e._worldVisible&&r&&(e._localTransformDirty&&=(e.updateLocalTransform(),!1),I.multiplyAffine(e.worldTransform.elements,0,t.worldTransform.elements,0,e.localTransform.elements,0),e._worldTransformId++,e._storeWorldTransform()),e._worldVisibleDirty=!1,e._worldTransformDirty=!e._worldVisible&&r;let a=e.children,o=a.length;for(let t=0;t<o;t++)od(a[t],e,n,r,i)}function sd(e,t){ad(e),eu(e),ce(e.camera,t);let n=x(e.camera).frame;return n.width<=0||n.height<=0?!1:(e._syncShadowSampling(),!0)}var cd=class{globalUniformGroup;globalBindGroup;globalTextureBindings;lastMaterialStoreBufferVersion=-1;_destroyed=!1;constructor(e,t,n){this.globalUniformGroup=e,this.globalBindGroup=t,this.globalTextureBindings=n}destroy(){this._destroyed||(this._destroyed=!0,this.globalBindGroup.destroy(),this.globalUniformGroup.buffer?.destroy())}};export{ao as A,ua as B,ss as C,ts as D,ns as E,uo as F,ra as G,sa as H,ro as I,sr as J,na as K,to as L,co as M,oo as N,es as O,io as P,nn as Q,eo as R,cs as S,as as T,ca as U,la as V,ia as W,sn as X,or as Y,on as Z,cc as _,lu as a,lc as b,tu as c,rl as d,il as f,dc as g,tl as h,du as i,lo as j,so as k,dl as l,ol as m,sd as n,cu as o,cl as p,dr as q,td as r,ou as s,cd as t,ll as u,ic as v,os as w,nc as x,rc as y,da as z};