import{C as e,E as t,J as n,O as r,V as i,Y as a,c as o,i as s,s as c,w as l}from"./Geometry-Bd26Qp5j.js";import{Ct as u,Dt as d,Et as f,Ht as p,J as m,Jt as h,Kt as g,L as _,St as v,Tt as y,V as b,Vt as x,Xt as S,Y as C,Yt as w,Z as T,Zt as E,_t as D,b as O,dt as k,f as A,ft as j,gt as ee,kt as te,l as ne,lt as re,mt as ie,n as ae,o as oe,on as se,ot as ce,pt as le,qt as ue,rt as de,st as et,tt as M,v as tt,vt as nt,xt as rt,yt as it}from"./MeshPipe-BYPi6dZE.js";import{n as at}from"./State-BRdJPCMR.js";import{r as ot}from"./RenderTarget-Bn4kT86P.js";import{B as st,C as ct,D as lt,E as ut,F as dt,G as en,H as tn,I as nn,J as rn,K as an,L as on,O as sn,Q as cn,R as ln,S as un,T as dn,U as er,V as tr,W as nr,X as rr,Y as ir,Z as ar,_ as or,a as sr,b as cr,c as lr,d as ur,f as dr,g as ei,h as ti,i as ni,j as ri,l as ii,n as ai,o as oi,p as si,q as ci,r as li,s as ui,t as di,u as ea,v as ta,w as na,x as ra,y as ia,z as aa}from"./View3DGlobalData-vuL8RCcn.js";function oa(e,t){let n=Object.create(null),r=E(t);for(let{name:e}of r)n[e]={resources:Object.create(null),storages:Object.create(null),uniformBuffers:Object.create(null),uniformGroups:Object.create(null)};for(let t of e)if(t.bindings)for(let[e,r]of Object.entries(t.bindings)){let t=n[e];if(t)for(let{name:n,spec:i,uniformGroup:a}of v(r,e)){let e=u(i);rt.has(e)?t.resources[n]=!0:f(e)?t.storages[n]=!0:d(e)?t.uniformBuffers[n]=!0:t.uniformGroups[a]=!0}}let i={};return r.forEach(({name:e},t)=>{let r=n[e],a={},o=0;r.uniformGroups[e]&&(a[o++]=e);for(let e in r.resources)a[o++]=e;for(let e in r.storages)a[o++]=e;for(let e in r.uniformBuffers)a[o++]=e;for(let t in r.uniformGroups)t!==e&&(a[o++]=t);i[t]=a}),i}var sa=1,ca=0xffffffff,la=class{data;_source;_texture;_capacity=0;constructor(e=256){this.ensureCapacity(e)}get texture(){return this._texture}get capacity(){return this._capacity}ensureCapacity(e){if(e<=this._capacity)return;let n=Math.max(256,this._capacity);for(;n<e;)n*=2;this._capacity=n;let i=Math.min(n,T),a=Math.ceil(n/i);this.data=new Uint32Array(i*a*sa).fill(ca),this._source?(this._source.resource=this.data,(this._source.width!==i||this._source.height!==a)&&this._source.resize(i,a)):(this._source=new r({resource:this.data,width:i,height:a,format:`r32uint`,scaleMode:`nearest`,alphaMode:`no-premultiply-alpha`,label:`InstanceIndex`}),this._texture=new t({source:this._source}))}upload(e,t){e<t&&de(this._source,e,t)}unload(){this._source?.unload()}destroy(){this._texture&&(this._texture.destroy(!0),this._texture=null,this._source=null,this.data=null)}};function ua(e,t){if(e.type===`mat2x2<f32>`)return`mat2(uintBitsToFloat(${t}.xy), uintBitsToFloat(${t}.zw))`;let n=`${t}${e.swizzle}`;return e.scalar===`u32`?n:e.scalar===`i32`?`${e.type===`vec4<i32>`?`ivec4`:`int`}(${n})`:`uintBitsToFloat(${n})`}function N(e){let t=[];t.push(`${e.struct} ${e.name}(uint index) {`),t.push(`  int base = ${e.base};`),t.push(`  ${e.struct} m;`);for(let[n,r]of ti(e.fields,e.read)){t.push(`  uvec4 t${n} = ${e.load(`base + ${n}`)};`);for(let e of r)t.push(`  m.${e.name} = ${ua(e,`t${n}`)};`)}return t.push(`  return m;`),t.push(`}`),t.join(`
`)}function da(e){let{layout:t,loaded:n,varyings:r}=e,i={},a=[`Instance instance = getInstance(renderInstance.x);`],o=[`Instance instance;`];for(let e of r){let n=t.struct[e],r=ta(e),s=n===`vec4<f32>`?`floatBitsToUint(instance.${e})`:n===`vec4<i32>`?`uvec4(instance.${e})`:`instance.${e}`,c=n===`vec4<f32>`?`uintBitsToFloat(${r})`:n===`vec4<i32>`?`ivec4(${r})`:r;i[r]=`vec4<u32>`,a.push(`${r} = ${s};`),o.push(`instance.${e} = ${c};`)}return{name:`instanceAccess:${t.key}`,interStage:i,bindings:{pipe:{uInstanceStoreTexture:`texture_2d<u32>`}},gl:{vertex:{header:N({name:`getInstance`,struct:`Instance`,fields:t.struct,read:n,base:`int(index) * ${t.stride/4}`,load:e=>`texelFetch(uInstanceStoreTexture, ${M(e)}, 0)`}),storeAccess:a.join(`
  `)},fragment:r.length?{storeAccess:o.join(`
  `)}:void 0}}}var eo={collectData(e){if(!ia(e.bits))return;let t=cr(e.bits,`gl`,e.inputs.instanceLayout,e.template);e.bits=[...e.bits,da(t)]}},to=[`x`,`y`,`z`,`w`],P=e=>({texel:e>>2,component:to[e&3]}),no=P(16),ro=P(18),io=P(20),ao=P(17),oo={name:`meshPipeVertexGl`,gl:{vertex:{header:`
      uniform int uInstanceBase;

      uvec4 fetchStoreTexel(int texel) {
        return texelFetch(uMeshStoreTexture, ${M(`texel`)}, 0);
      }
      `,input:`
      int instanceSlot = uInstanceBase + gl_InstanceID;
      uvec4 renderInstance = texelFetch(uRenderInstanceTexture, ${M(`instanceSlot`)}, 0);

      int storeTexel = int(renderInstance.x) * 6;

      modelMatrix = uBatchWorldMatrix * mat4(
        uintBitsToFloat(fetchStoreTexel(storeTexel)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 1)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 2)),
        uintBitsToFloat(fetchStoreTexel(storeTexel + 3)));

      uvec4 indexLanes = fetchStoreTexel(storeTexel + ${no.texel});
      float bonePitIndex = float(indexLanes.${no.component});
      vec2 morphData = vec2(
        float(fetchStoreTexel(storeTexel + ${io.texel}).${io.component}),
        float(int(indexLanes.${ro.component})));
      `}}},F={name:`materialRowGl`,gl:{vertex:{input:`vMaterialIndex = indexLanes.${ao.component};`}}};function so(e){let t=e?` * 2`:``;return{name:e?`morphTargetNormalGl`:`morphTargetGl`,bindings:{pipe:{uMorphTexture:`texture_2d<f32>`,uGeometryTexture:`texture_2d<u32>`}},gl:{vertex:{header:`
        vec4 fetchMorphTexel(int texel) {
          return texelFetch(uMorphTexture, ${M(`texel`)}, 0);
        }

        float fetchMorphWeight(int index) {
          return fetchMorphTexel(index >> 2)[index & 3];
        }

        uvec4 fetchGeometryMorphFacts(int geometryIndex) {
          int texel = geometryIndex * 2 + 1;
          return texelFetch(uGeometryTexture, ${M(`texel`)}, 0);
        }
      `,deform:`
        if (morphData.x != 0.0) {
          uvec4 morphFacts = fetchGeometryMorphFacts(int(morphData.y));
          int morphTargetCount = int(morphFacts.y);
          int vidLocal = gl_VertexID - int(morphFacts.z);
          int morphDeltaTexel = int(morphFacts.x) / 4 + vidLocal * morphTargetCount${t};
          int morphWeightIndex = int(morphData.x);
          vec3 morphedPosition = position.xyz;${e?`
          vec3 morphedNormal = normal;`:``}
          for (int morphIndex = 0; morphIndex < morphTargetCount; morphIndex++) {
            float morphWeight = fetchMorphWeight(morphWeightIndex + morphIndex);
            if (morphWeight != 0.0) {
              morphedPosition += fetchMorphTexel(morphDeltaTexel + morphIndex${t}).xyz * morphWeight;${e?`
              morphedNormal += fetchMorphTexel(morphDeltaTexel + morphIndex * 2 + 1).xyz * morphWeight;`:``}
            }
          }
          position = vec4(morphedPosition, position.w);${e?`
          normal = normalize(morphedNormal);`:``}
        }
      `}}}}var co=so(!1),lo=so(!0),uo={name:`skinningGl`,attributes:{aJoints:`uint8x4`,aWeights:`float32x4`},bindings:{pipe:{uBonePitTexture:`texture_2d<f32>`}},gl:{vertex:{header:`
        void getBoneRows(uint jointIndex, uint bonePitIndex, out vec4 r0, out vec4 r1, out vec4 r2) {
          int baseTexel = int(bonePitIndex + jointIndex) * 3;

          r0 = texelFetch(uBonePitTexture, ${M(`baseTexel`)}, 0);
          r1 = texelFetch(uBonePitTexture, ${M(`baseTexel + 1`)}, 0);
          r2 = texelFetch(uBonePitTexture, ${M(`baseTexel + 2`)}, 0);
        }
      `,deform:`
        vec4 skinRow0, skinRow1, skinRow2;
        vec4 b0, b1, b2;

        getBoneRows(uint(aJoints.x), uint(bonePitIndex), b0, b1, b2);
        skinRow0 = b0 * aWeights.x;
        skinRow1 = b1 * aWeights.x;
        skinRow2 = b2 * aWeights.x;

        getBoneRows(uint(aJoints.y), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.y;
        skinRow1 += b1 * aWeights.y;
        skinRow2 += b2 * aWeights.y;

        getBoneRows(uint(aJoints.z), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.z;
        skinRow1 += b1 * aWeights.z;
        skinRow2 += b2 * aWeights.z;

        getBoneRows(uint(aJoints.w), uint(bonePitIndex), b0, b1, b2);
        skinRow0 += b0 * aWeights.w;
        skinRow1 += b1 * aWeights.w;
        skinRow2 += b2 * aWeights.w;

        position = vec4(dot(skinRow0, position), dot(skinRow1, position), dot(skinRow2, position), position.w);
        normal = vec3(dot(skinRow0.xyz, normal), dot(skinRow1.xyz, normal), dot(skinRow2.xyz, normal));
        tangent = vec3(dot(skinRow0.xyz, tangent), dot(skinRow1.xyz, tangent), dot(skinRow2.xyz, tangent));
      `}}},I=[],es={name:`meshPipeGl`,bindings:{pipe:{uMeshStoreTexture:`texture_2d<u32>`,uRenderInstanceTexture:`texture_2d<u32>`,uBonePitTexture:`texture_2d<f32>`,uMorphTexture:`texture_2d<f32>`,uGeometryTexture:`texture_2d<u32>`,batchTransform:{uBatchWorldMatrix:`mat4x4<f32>`}}}};function L(e){let t=e.geometry;return I.length=0,I.push(es,oo,nn(t.attributes.aPosition.format)),e._morph&&I.push(t.hasMorphNormals?lo:co),e.skeleton&&I.push(uo),I}var ts=[eo];function ns(e){return new c({uMeshStoreTexture:k.source,uRenderInstanceTexture:k.source,uBonePitTexture:t.EMPTY.source,uMorphTexture:t.EMPTY.source,uGeometryTexture:k.source,batchTransform:e.batchTransform,uInstanceStoreTexture:k.source})}var rs={atlas:null,indexCount:void 0,firstIndex:void 0},is=new Float32Array(24),as=class{batchTransform=new o({uBatchWorldMatrix:{value:new se,type:`mat4x4<f32>`}},{isStatic:!0,ubo:!1});_materialSystem;constructor(e){this._materialSystem=e}build(e){let{renderables:t,list:n,globalBindGroup:r,passBit:i,batch:a,view3d:o}=e,{commandList:s,drawData:c}=n,l=t.count;if(l===0)return 0;s.clear(),this._ensureCapacity(n,l);let u=t.indices,d=t.items,f=n.glData.indexStaging,p=d[u[0]],m=p._passCache[i],h=p.geometry._geometryAtlasAllocation||rs,g=m.batchKey,_=h.atlas?h.atlas.geometry:p.geometry,v=m.shader,y=oe(g,m.state),b=m.topology,x=p.material,S=m.bindsMaterial,C=0,w=0,T=0,E=x,D=!1;S&&s.captureMaterialTextures(x),f[0]=p._storeIndex;for(let e=1;e<l;e++){p=d[u[e]],m=p._passCache[i],f[e]=p._storeIndex;let t=m.batchKey,n=p.material,l=t!==g;if(!l&&(!S||n===x))continue;let O=!l&&x._textureSetId===n._textureSetId;if(O){if(D){x=n;continue}if(s.count-T+2>16){s.count=T,C=w,D=!0;let e=d[u[w]];v=e._passCache[i].mergedShader??=this._materialSystem.compilePassShader(e.material,o.passByBit[i],o,L(e),{inputs:ae(e),form:`merged`,bind:!1,plugins:ts,instanceLayout:a.instanceStoreBuffer?.layout,materialRowBitGl:F}).shader,x=n;continue}}let k=s.next();k.geometry=_,k.shader=v,k.globalBindGroup=r,k.batchBindGroup=S?D?E._getMergedBindGroup():x._getBindGroup():void 0,k.state=y,k.topology=b,k.batchKey=g,k.textureSetId=S?E._textureSetId:0,k.merged=S&&D,s.captureGeometry(_);let A=(s.count-1)*5,j=c.ensureCapacity(s.count);j[A]=h.indexCount??(_.indexCount||_.indexBuffer.data.length),j[A+1]=e-C,j[A+2]=h.firstIndex||0,j[A+3]=0,j[A+4]=C,C=e;let ee=n!==x;x=n,O||(l&&(h=p.geometry._geometryAtlasAllocation||rs,g=t,_=h.atlas?h.atlas.geometry:p.geometry,y=oe(t,m.state),b=m.topology,S=m.bindsMaterial),v=m.shader,w=e,T=s.count,E=n,D=!1),S&&(ee||l)&&(O?s.refreshMaterialBindings(n):s.captureMaterialTextures(n))}{let e=s.next();e.geometry=_,e.shader=v,e.globalBindGroup=r,e.batchBindGroup=S?D?E._getMergedBindGroup():x._getBindGroup():void 0,e.state=y,e.topology=b,e.batchKey=g,e.textureSetId=S?E._textureSetId:0,e.merged=S&&D,s.captureGeometry(_);let t=(s.count-1)*5,n=c.ensureCapacity(s.count);n[t]=h.indexCount??(_.indexCount||_.indexBuffer.data.length),n[t+1]=l-C,n[t+2]=h.firstIndex||0,n[t+3]=0,n[t+4]=C}return s.endBuild(),n.glData.lastVisibilityDirtyId=-1,l}draw(e,t,n,r,i,a){let o=t.glData.indexTexture;if(!o)return;let s=r!==null&&n.cull!==`off`;(s||t.glData.lastVisibilityDirtyId!==n._visibilityDirtyId)&&this._compact(t,n,s?r:null,o),this.batchTransform.uniforms.uBatchWorldMatrix=n.renderData.worldTransform,this.batchTransform.update();let c=e.gl,l=e.shader,u=e.geometry,d=e.state,f=t.commandList,p=f.count,m=t.drawData.drawCalls;for(let e=0;e<p;e++){let t=e*5;if(m[t+1]===0||m[t]===0)continue;let n=f.commands[e];n.shader.groups[0]=n.globalBindGroup,n.shader.groups[1]=i.bindGroup,n.shader.groups[2]=a,n.batchBindGroup&&(n.shader.groups[3]=n.batchBindGroup),l.bind(n.shader),u.bind(n.geometry,l._activeProgram),n.state&&d.set(n.state);let r=l._getProgramData(l._activeProgram).uniformData.uInstanceBase?.location;r!==void 0&&c.uniform1i(r,m[t+4]),u.draw(n.topology,m[t],m[t+2],m[t+1])}}_compact(e,t,n,r){let i=e.glData,a=e.commandList.count,o=e.drawData.drawCalls,s=e.view.count,c=t.storeBuffer.visible;n!==null&&t._ensureSpheres();let l=t.storeBuffer.boundingSpheres,u=i.indexStaging,d=r.data,f=n===null?null:ne(n.planesData,t.storeBuffer.data),p=f??is,m=s,h=0;for(let e=0;e<a;e++){let t=o[e*5+4],n=e+1<a?o[(e+1)*5+4]:s,r=t;for(let e=t;e<n;e++){let t=u[e];if(c[t]!==0){if(f!==null){let e=t*4,n=l[e+3];if(n>=0){let t=l[e],r=l[e+1],i=l[e+2];if(p[0]*t+p[1]*r+p[2]*i+p[3]<-n||p[4]*t+p[5]*r+p[6]*i+p[7]<-n||p[8]*t+p[9]*r+p[10]*i+p[11]<-n||p[12]*t+p[13]*r+p[14]*i+p[15]<-n||p[16]*t+p[17]*r+p[18]*i+p[19]<-n||p[20]*t+p[21]*r+p[22]*i+p[23]<-n)continue}}d[r]!==t&&(d[r]=t,r<m&&(m=r),h=r+1),r++}}o[e*5+1]=r-t}r.upload(m,h),e.glData.lastVisibilityDirtyId=t._visibilityDirtyId}_ensureCapacity(e,t){let n=e.glData,r=n.indexTexture??=new la(Math.max(256,t));r.ensureCapacity(t),(!n.indexStaging||n.indexStaging.length<r.data.length)&&(n.indexStaging=new Uint32Array(r.data.length))}},os=256,ss=8,cs=32,ls=256*cs*ss*os,us={"point-list":0,"line-list":1,"line-strip":2,"triangle-list":3,"triangle-strip":4},ds=new Map,ec=0;function tc(e,t,n){var r,i;let a=((t.data*cs+t._blendModeId)*ss+us[n])*os+(r=t.polygonOffset,(i=ds.get(r))===void 0&&(i=ec++,ds.set(r,i)),i);return e*ls+a}var nc=class{bindGroup;_meshPipe;_view3d;_renderer;_lastAtlasBufferVersion=-1;_lastMorphStoreBufferVersion=-1;constructor(e,t){this._meshPipe=e,this._view3d=e.view3d,this._renderer=t,this.bindGroup=ns(t.mesh3d.batcher)}computeBatchKey(e,t){let n=e._passCache[t];return tc(n.shader.uid,n.state,n.topology)}compilePassShader(e,t,n){return this._renderer.material3d.compilePassShader(e.material,n,this._view3d,L(e),{inputs:ae(e),bind:!1,plugins:ts,instanceLayout:t.instanceStoreBuffer?.layout,materialRowBitGl:F})}update(){let{atlasPool:e,geometryDataStoreBuffer:t,morphStoreBuffer:n}=this._renderer.mesh3d;e.update(),t.update(),(this._lastAtlasBufferVersion!==e.bufferVersion||this._lastMorphStoreBufferVersion!==n.bufferVersion)&&(this._lastAtlasBufferVersion=e.bufferVersion,this._lastMorphStoreBufferVersion=n.bufferVersion,this._meshPipe.invalidateDrawCaches());let r=this.bindGroup;r.setResource(this._meshPipe.bonePit.texture.source,`uBonePitTexture`),r.setResource(n.texture.source,`uMorphTexture`),r.setResource(t.texture.source,`uGeometryTexture`)}draw(e,t){let n=this._view3d,r=this._renderer,i=this._renderer.mesh3d.batcher,{passBit:a,cameraData:o,cullFrustum:s}=e,c=e.sort===`distance`,l=this.bindGroup;for(let u of this._meshPipe.batches){if(!u.renderData._worldVisible)continue;let d=u.drawLists[a];if(!d)continue;let f=d.view,p;f.count!==0&&(c?(u.isUserBatch?sr(f,o.position,u.storeBuffer.data,u.renderData.worldTransform):oi(f,u.storeBuffer.data,o.position),p=d.isDrawStale()||d.isOrderStale()):p=d.nextBuild(n._updateTick,!e.cacheable),p&&(d.claimDrawBuilt(),i.build({renderables:f,list:d,globalBindGroup:t.globalBindGroup,passBit:a,batch:u,view3d:n})),rc(l,u,d),i.draw(r,d,u,s,o,l))}}destroy(){this.bindGroup.destroy()}};function rc(e,t,n){e.setResource(t.storeBuffer.texture.source,`uMeshStoreTexture`),n.glData.indexTexture&&e.setResource(n.glData.indexTexture.texture.source,`uRenderInstanceTexture`),e.setResource(t.instanceStoreBuffer?.texture.source??k.source,`uInstanceStoreTexture`)}var ic=class{static extension={type:[n.WebGLSystem],name:`mesh3d`};_morphStoreBuffer=null;_geometryDataStoreBuffer=null;_atlasPool=null;_batcher=null;_renderer;constructor(e){this._renderer=e}createMeshAdaptor(e){return new nc(e,this._renderer)}get morphStoreBuffer(){return this._morphStoreBuffer??=new li}get geometryDataStoreBuffer(){return this._geometryDataStoreBuffer??=new ni}get atlasPool(){return this._atlasPool??=ui.from({rebaseIndices:!0})}get batcher(){return this._batcher??=new as(this._renderer.material3d)}destroy(){this._morphStoreBuffer?.destroy(),this._morphStoreBuffer=null,this._geometryDataStoreBuffer?.destroy(),this._geometryDataStoreBuffer=null,this._atlasPool=null,this._batcher=null}};function R(e){return Number.isInteger(e)?`${e}.0`:`${e}`}function ac(e){let t=e.some(([e,t])=>e!==0||t!==0),n=([e,t])=>e===0&&t===0?`uv`:`uv + vec2(${R(e)}, ${R(t)}) * texelSize`,r=[`      float currentDepth = depth - params.x / lightSpacePos.w;`];if(t&&r.push(`      float texelSize = 1.0 / params.z;`),r.push(`      float fl = float(layer);`,``),e.length===1)r.push(`      return texture(uShadowMap, vec4(${n(e[0])}, fl, currentDepth));`);else{let t=e.map(e=>`        texture(uShadowMap, vec4(${n(e)}, fl, currentDepth))`).join(` +
`);r.push(`      float shadow =
${t};`,``,`      return shadow / ${R(e.length)};`)}return r.join(`
`)}function z(e){var t;return{name:`shadowGl:${e}`,structs:{ShadowData:dt},bindings:{global:{uShadowMap:`texture_depth_2d_array`,uShadowData:`array<vec4<f32>, 96>`}},gl:{header:`

    ShadowData getShadowData(int index) {
      int offset = index * 6;
      ShadowData sd;
      sd.lightSpaceMatrix = mat4(
        uShadowData[offset + 0],
        uShadowData[offset + 1],
        uShadowData[offset + 2],
        uShadowData[offset + 3]
      );
      sd.shadowParams = uShadowData[offset + 4];
      sd.cascadeSplits = uShadowData[offset + 5];
      return sd;
    }

    float sampleShadowLayer(int layer, mat4 lightSpaceMatrix, vec3 worldPos, vec3 normal, vec3 params, float NdotL) {
      vec3 biasedPos = worldPos + normal * (params.y * (1.0 - NdotL));
      vec4 lightSpacePos = lightSpaceMatrix * vec4(biasedPos, 1.0);
      vec3 projPos = lightSpacePos.xyz / lightSpacePos.w;

      vec2 uv = projPos.xy * 0.5 + 0.5;
      float depth = projPos.z * 0.5 + 0.5;

      vec3 uvd = vec3(uv, depth);
      if (any(notEqual(clamp(uvd, 0.0, 1.0), uvd))) {
        return 1.0;
      }

${ac(lt[e])}
    }

    float calculateShadow(
      Light light,
      vec3 worldPos,
      vec3 normal,
      float NdotL
    ) {
      int baseIndex = int(light.shadowDataIndex);

      if (baseIndex == -1) {
        return 1.0;
      }

      ShadowData base = getShadowData(baseIndex);
      int last = int(base.shadowParams.w) - 1;

      if (last < 1) {
        return sampleShadowLayer(baseIndex, base.lightSpaceMatrix, worldPos, normal, base.shadowParams.xyz, NdotL);
      }

      float viewDepth = -(uViewMatrix * vec4(worldPos, 1.0)).z;
      vec3 splits = base.cascadeSplits.xyz;

      vec3 crossed = step(splits, vec3(viewDepth));
      int cascadeIndex = int(min(dot(crossed, vec3(1.0)), float(last)));

      int idx = baseIndex + cascadeIndex;
      ShadowData sd = getShadowData(idx);
      float shadow = sampleShadowLayer(idx, sd.lightSpaceMatrix, worldPos, normal, sd.shadowParams.xyz, NdotL);

${(t=rr[e])===0?`      return shadow;`:`      if (cascadeIndex == last) {
        return shadow;
      }

      vec3 hot = vec3(float(cascadeIndex == 0), float(cascadeIndex == 1), float(cascadeIndex == 2));
      float splitFar = dot(splits, hot);
      float splitNear = dot(splits, vec3(hot.y, hot.z, 0.0));

      float band = max((splitFar - splitNear) * ${R(t)}, 1e-4);
      float blend = clamp((viewDepth - splitFar + band) / band, 0.0, 1.0);

      if (blend <= 0.0) {
        return shadow;
      }

      ShadowData nd = getShadowData(idx + 1);
      float next = sampleShadowLayer(idx + 1, nd.lightSpaceMatrix, worldPos, normal, nd.shadowParams.xyz, NdotL);

      return mix(shadow, next, blend);`}
    }
  `}}}var oc={hard:z(`hard`),pcf:z(`pcf`),"pcf-high":z(`pcf-high`)},sc={float32:`float`,float32x2:`vec2`,float32x3:`vec3`,float32x4:`vec4`,sint32:`int`,sint32x2:`ivec2`,sint32x3:`ivec3`,sint32x4:`ivec4`,uint32:`uint`,uint32x2:`uvec2`,uint32x3:`uvec3`,uint32x4:`uvec4`,float16x2:`vec2`,float16x4:`vec4`,unorm8x2:`vec2`,unorm8x4:`vec4`,snorm8x2:`vec2`,snorm8x4:`vec4`,uint8x2:`uvec2`,uint8x4:`uvec4`,sint8x2:`ivec2`,sint8x4:`ivec4`,unorm16x2:`vec2`,unorm16x4:`vec4`,snorm16x2:`vec2`,snorm16x4:`vec4`,uint16x2:`uvec2`,uint16x4:`uvec4`,sint16x2:`ivec2`,sint16x4:`ivec4`};function cc(t){return sc[t]||(e(`[compileAttributesGlsl] Unknown vertex format: "${t}"`),`vec4`)}function lc(t,n,r){e(`[compileAttributesGlsl] Attribute "${t}" redefined with different format: "${r}" → "${n}". Keeping original.`)}function uc(e,t={}){let{useLocations:n=!0}=t,r=new Map;for(let t of e)if(t.attributes)for(let[e,n]of Object.entries(t.attributes))r.has(e)?r.get(e)!==n&&lc(e,n,r.get(e)):r.set(e,n);let i=[],a=0;for(let[e,t]of r){let r=cc(t);n?i.push(`layout(location = ${a++}) in ${r} ${e};`):i.push(`in ${r} ${e};`)}return i.join(`
`)}var dc={collectData(e){if(e.stage===`vertex`){let t=e.data.glsl??={};t.attributes??=uc(e.bits,{useLocations:e.glslOptions?.useLocations})}},injectCode(e){return e.stage===`vertex`?{header:e.data.glsl.attributes}:{}}},B={f32:`float`,i32:`int`,u32:`uint`,"vec2<f32>":`vec2`,"vec3<f32>":`vec3`,"vec4<f32>":`vec4`,"vec2<i32>":`ivec2`,"vec3<i32>":`ivec3`,"vec4<i32>":`ivec4`,"vec2<u32>":`uvec2`,"vec3<u32>":`uvec3`,"vec4<u32>":`uvec4`},V={...B,bool:`bool`,"mat2x2<f32>":`mat2`,"mat3x3<f32>":`mat3`,"mat4x4<f32>":`mat4`,"mat2x3<f32>":`mat2x3`,"mat2x4<f32>":`mat2x4`,"mat3x2<f32>":`mat3x2`,"mat3x4<f32>":`mat3x4`,"mat4x2<f32>":`mat4x2`,"mat4x3<f32>":`mat4x3`,"texture_2d<f32>":`sampler2D`,"texture_2d<u32>":`usampler2D`,"texture_2d<i32>":`isampler2D`,"texture_2d_array<f32>":`sampler2DArray`,"texture_3d<f32>":`sampler3D`,"texture_cube<f32>":`samplerCube`,texture_depth_2d:`sampler2DShadow`,texture_depth_2d_array:`sampler2DArrayShadow`,texture_depth_cube:`samplerCubeShadow`,texture_depth_cube_array:`samplerCubeArrayShadow`,sampler:``,sampler_comparison:``};function el(e){let t=e.match(/^array<(.+),\s*(\d+)>$/);return t?{baseType:t[1],size:t[2]}:null}function tl(e){let t=el(e);if(t){let e=V[t.baseType]??t.baseType;return e?{glslType:e,arraySize:t.size}:null}let n=V[e];return n===void 0?e:n||null}var nl=new Set([`sampler2D`,`usampler2D`,`isampler2D`,`sampler2DArray`,`sampler3D`,`samplerCube`,`sampler2DShadow`,`sampler2DArrayShadow`,`samplerCubeShadow`,`samplerCubeArrayShadow`]);function H(e){return`u${y(e)}`}function U(e,t){return`${e}_${t}`}function rl(e){let t=V[e];return t===void 0?e:t||e}function W(t,n,r){e(`[collectBindingsGlsl] Binding "${t}" redefined with different type: "${r}" → "${n}". Keeping original.`)}function il(t,n){let r=E(n),i=Object.create(null);for(let{name:e}of r)i[e]={uniformGroups:Object.create(null),resources:Object.create(null),uniformBuffers:Object.create(null)};let a=Object.create(null);for(let e of t)if(e.structs)for(let[t,n]of Object.entries(e.structs))t in a||(a[t]=n);for(let n of t)if(n.bindings)for(let[t,r]of Object.entries(n.bindings)){if(!r)continue;let o=y(t),s=t in i;for(let{name:c,spec:l,uniformGroup:p}of v(r,t)){let r=u(l);if(f(r))continue;if(d(r)){if(!s)continue;let o=te(r);if(!o){e(`[collectBindingsGlsl] Bit "${n.name}" binding "${c}" has invalid uniform buffer type: "${r}". Expected format: uniform<StructName>`);continue}let l=i[t].uniformBuffers;c in l?l[c]!==o&&W(c,o,l[c]):(l[c]=o,a[o]??={});continue}let m=tl(r);if(!m)continue;let h=typeof m==`object`,g=h?m.glslType:m,_=h?m.arraySize:void 0;if(nl.has(g)){if(s){let e=i[t].resources;c in e?e[c]!==g&&W(c,g,e[c]):e[c]=g}}else{let e=s?p:t;if(s){let n=i[t].uniformGroups[e]??=Object.create(null);c in n||(n[c]={glslType:g,arraySize:_})}if(e!==t)continue;o in a||(a[o]={});let n=a[o];n[c]&&n[c]!==r?W(c,r,n[c]):n[c]=r}}}return{groups:r,bindGroups:i,structs:a}}function al(e,t,n){if(!function(e){let t=el(e),n=t?t.baseType:e;return/^mat[234]x2</.test(n)?!t&&n===`mat2x2<f32>`:!t||n.startsWith(`vec4`)||n.startsWith(`mat`)}(n))throw Error(`[emitBindingsGlsl] Field "${t}" of uniform block "${e}" is "${n}", which std140 lays out differently from WGSL. A buffer-backed block takes scalars, vectors, mat2x2<f32>, matrices of vec3 or vec4 columns, and arrays of 16-byte elements.`);if(n===`mat2x2<f32>`)return[`  vec2 ${U(t,0)};`,`  vec2 ${U(t,1)};`];let r=tl(n);return[`  ${G(t,typeof r==`object`?r:{glslType:r})};`]}function G(e,t){return t.arraySize?`${t.glslType} ${e}[${t.arraySize}]`:`${t.glslType} ${e}`}function ol(e,t){let{groups:n,bindGroups:r}=e;for(let e in r){let{uniformBuffers:n}=r[e];for(let e in n){let r=n[e];if(Object.keys(t[r]??{}).length===0)throw Error(`[emitBindingsGlsl] Binding "${e}" is "uniform<${r}>", but no bit declares fields for a "${r}" struct.`)}}let i=[];for(let e in t){let n=e.charAt(0).toLowerCase()+e.slice(1);if(r[n]?.uniformGroups[n])continue;let a=t[e];i.push(`struct ${e} {`);for(let[e,t]of Object.entries(a))i.push(`  ${rl(t)} ${e};`);i.push(`};`)}for(let{name:e,ubo:a}of n){let n=r[e],o=n.uniformGroups[e];if(o&&a){i.push(`layout(std140) uniform ${e} {`);for(let e in o)i.push(`  ${G(e,o[e])};`);i.push(`};`)}else if(o)for(let e in o)i.push(`uniform ${G(e,o[e])};`);for(let e in n.resources)i.push(`uniform ${n.resources[e]} ${e};`);for(let e in n.uniformBuffers){let r=t[n.uniformBuffers[e]];i.push(`layout(std140) uniform ${e} {`);for(let t in r)i.push(...al(e,t,r[t]));i.push(`} ${H(e)};`)}for(let t in n.uniformGroups){if(t===e)continue;let r=n.uniformGroups[t];for(let e in r)i.push(`uniform ${G(e,r[e])};`)}}return i.join(`
`)}var sl={collectData(e){let t=e.data.glsl??={};t.bindingGroups===void 0&&(t.bindingGroups=il(e.bits,e.template),e.data.structs=t.bindingGroups.structs)},injectCode(e){let t=e.data.glsl;return t.bindings??=ol(t.bindingGroups,e.data.structs),{header:t.bindings}}},cl=`{{writeOutputs}}`;function ll(e){return`frag${e[0].toUpperCase()}${e.slice(1)}`}function ul(e,t){let n=[`struct Outputs {`];for(let t in e)n.push(`  ${B[e[t]]} ${t};`);n.push(`};`,``);for(let r=0;r<t.length;r++)e[t[r]]&&n.push(`layout(location = ${r}) out ${B[e[t[r]]]} ${ll(t[r])};`);return n.join(`
`)}var dl={collectData(e){e.templateString.includes(cl)&&(e.data.outputs=h(e.bits))},injectCode(e){let t=e.data.outputs;if(!t)return{};let n=e.outputLocations,r=[],i=[];for(let e in t)r.push(`${B[t[e]]}(0)`);for(let e=0;e<n.length;e++)t[n[e]]&&i.push(`${ll(n[e])} = outputs.${n[e]};`);return{header:ul(t,n),declareOutputs:`Outputs outputs = Outputs(${r.join(`, `)});`,writeOutputs:i.join(`
`)}}},eu={collectData(e){e.data.groupMap||(e.data.groupMap=oa(e.bits,e.template))}},tu={collectData(e){e.data.headers||(e.data.headers=e.bits.map(e=>e.gl?.header).filter(e=>!!(e&&/\S/.test(e))))},injectCode(e){return{header:e.data.headers.join(`
`)}}},nu=new Set([`position`,`frontFacing`,`sampleIndex`,`sampleMask`]);function ru(e){return e===`i32`||e===`u32`||e.includes(`<i32>`)||e.includes(`<u32>`)}function iu(t){return B[t]||(e(`[compileInterStageGlsl] Unknown inter-stage type: "${t}"`),`vec4`)}function au(t,n,r){e(`[compileInterStageGlsl] Inter-stage variable "${t}" redefined with different type: "${r}" → "${n}". Keeping original.`)}function ou(e,t={}){let{useLocations:n=!0}=t,r=new Map;for(let t of e)if(t.interStage)for(let[e,n]of Object.entries(t.interStage))nu.has(e)||(r.has(e)?r.get(e)!==n&&au(e,n,r.get(e)):r.set(e,n));let i=[],a=0;for(let[e,t]of r){let r=iu(t),o=ru(t)?`flat `:``;n?i.push(`layout(location = ${a++}) ${o}out ${r} ${e};`):i.push(`${o}out ${r} ${e};`)}let o=[];a=0;for(let[e,t]of r){let r=iu(t),i=ru(t)?`flat `:``;n?o.push(`layout(location = ${a++}) ${i}in ${r} ${e};`):o.push(`${i}in ${r} ${e};`)}return{vertex:i.join(`
`),fragment:o.join(`
`)}}var su={collectData(e){let t=e.data.glsl??={};t.interStage??=ou(e.bits,{useLocations:e.glslOptions?.useLocations})},injectCode(e){let t=e.data.glsl.interStage;return{header:e.stage===`vertex`?t.vertex:t.fragment}}},cu={collectData(e){e.data.overrides=ur(e.bits)},injectCode(e){let t=e.glslOptions?.overrides??{};return{header:si(e.data.overrides,t)}}},K=`#version 300 es`,lu=`precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
precision highp isampler2D;
precision highp sampler3D;
precision highp samplerCube;
precision highp sampler2DArray;
precision highp sampler2DShadow;
precision highp samplerCubeShadow;
precision highp sampler2DArrayShadow;`,uu={preCompile(t){let{templateString:n}=t;n.includes(K)?t.templateString=n.replace(K,`${K}
${lu}`):e(`[compileShader] ${t.stage===`vertex`?`Vertex`:`Fragment`} template has no '${K}' line - highp precision will not be declared.`)}},du=/\{\{(.*?)\}\}/g;function ed(e){let t=new Set;for(let n of Object.values(e))for(let e of n)if(e)for(let n of e.matchAll(du))t.add(n[1]);return t}function td(t,n,r){let i=ra(t),a=ed(n);for(let[t,o]of Object.entries(n))o.some(e=>e&&/\S/.test(e))&&!i.has(t)&&!a.has(t)&&e(`[compileShader] ${r===`vertex`?`Vertex`:`Fragment`} generated code for slot {{${t}}} but template doesn't have it.`)}var nd={injectCode(e){if(!e.stage)return{};let t=un(e.bits,`gl`,e.stage),n={};for(let[e,r]of Object.entries(t))n[e]=r.join(`
`);let r={};for(let[e,t]of Object.entries(n))r[e]=[t];return td(e.templateString,r,e.stage),n}};function rd(t,n,r){n&&/\S/.test(n)&&!t.includes(`{{header}}`)&&e(`[compileShader] ${r===`vertex`?`Vertex`:`Fragment`} template missing {{header}} slot - bindings, attributes, and inter-stage variables will not be injected.`)}function q(e){let{bits:t,template:n,extraPlugins:r=[],inputs:i={},outputLocations:a=ue,...o}=e,s=ie(t),c=[uu,eu,cu,sl,su,dl,dc,tu,nd],l=[...r,...c],u={bits:s,template:n,templateString:n.gl.vertex,data:{},stage:`vertex`,glslOptions:o,inputs:i,outputLocations:a},d=ea(u,l);rd(n.gl.vertex,u.data.headers.join(``),`vertex`);let f={bits:s,template:n,templateString:n.gl.fragment,data:u.data,stage:`fragment`,glslOptions:o,inputs:i,outputLocations:a},p=ea(f,l);return rd(n.gl.fragment,f.data.headers.join(``),`fragment`),{vertex:d,fragment:p,structs:f.data.structs??{},groupMap:f.data.groupMap,bits:f.bits}}var id={injectCode(e){let t=e.data.structs?.Material;return t?{textureGetters:function(e){return N({name:`getMaterial`,struct:`Material`,fields:e,base:`int(index)`,load:e=>`texelFetch(uMaterialStorage, ${M(e)}, 0)`})}(t),storeAccess:`Material material = getMaterial(vMaterialIndex);`}:{}}},J=H(`material`);function ad(e){let t=[`Material getMaterial() {`,`  Material m;`];for(let n in e){let r=e[n]===`mat2x2<f32>`?`mat2(${J}.${U(n,0)}, ${J}.${U(n,1)})`:`${J}.${n}`;t.push(`  m.${n} = ${r};`)}return t.push(`  return m;`,`}`),t.join(`
`)}var od={injectCode(e){let t=e.data.structs?.Material;return t?{textureGetters:ad(t),storeAccess:`Material material = getMaterial();`}:{}}},Y={name:`globalGl`,structs:{Light:ri,ShadowData:dt},bindings:{global:{uGlobalLightParams:`vec4<f32>`,uTime:`f32`,uFogColor:`vec3<f32>`,uDisplayExposure:`f32`,uFogParams:`vec3<f32>`,uExposure:`f32`,uHemisphereSky:`vec3<f32>`,uHemisphereGround:`vec3<f32>`,uHemisphereUp:`vec3<f32>`,uEnvironmentMaxMipLevel:`f32`,uLightData:`array<vec4<f32>, 128>`,uShadowData:`array<vec4<f32>, 96>`,uEnvironmentTexture:`texture_cube<f32>`,uBrdfLutTexture:`texture_2d<f32>`,uMaterialStorage:`texture_2d<u32>`,uShadowMap:`texture_depth_2d_array`,uOpaqueDepthTexture:`texture_2d<f32>`,uOpaqueColorTexture:`texture_2d<f32>`}},gl:{header:`
const float LIGHT_DIRECTIONAL = 0.0;
const float LIGHT_POINT = 1.0;
const float LIGHT_SPOT = 2.0;
`}};function X(e,n){let r=e._gpuData[n.uid];if(!r){let i=ir(e._lightDataList.data,e._shadowDataList.data,{uEnvironmentMaxMipLevel:{value:0,type:`f32`}}),a=new c({global:i,uEnvironmentTexture:ce.source,uBrdfLutTexture:t.EMPTY.source,uMaterialStorage:k.source,uShadowMap:et.source,uOpaqueDepthTexture:t.EMPTY.source,uOpaqueColorTexture:t.EMPTY.source});r=new di(i,a,{opaqueColor:{group:a,slot:`uOpaqueColorTexture`},opaqueDepth:{group:a,slot:`uOpaqueDepthTexture`},shadowMap:{group:a,slot:`uShadowMap`}}),e._gpuData[n.uid]=r}return r}function sd(e,t,n,r){let[i,a]=n?[`, int layer`,`vec3(uv, float(layer))`]:[``,`uv`],o=[`vec4 ${e}Direct(vec2 uv${i}) {`,`  return textureLod(uMaterialTexture${t}, ${a}, 0.0);`,`}`,`vec4 ${e}Grad(vec2 uv${i}, vec2 ddx, vec2 ddy) {`,`  return textureGrad(uMaterialTexture${t}, ${a}, ddx, ddy);`,`}`];return r&&o.push(`vec4 ${e}(vec2 uv${i}) {`,`  return texture(uMaterialTexture${t}, ${a});`,`}`),o}function Z(e){return{collectData(t){t.bits.some(e=>e.name.startsWith(`materialBindings:`))||t.bits.unshift(le(t.bits,e))},injectCode(e){let t=ee(e.bits),n=e.inputs.textureUvSets,r=new Set(e.bits.flatMap(e=>Object.keys(e.interStage??{}))),i=[],a=[],o=e.stage===`fragment`;for(let e=0;e<t.length;e++){let{name:s,type:c}=t[e];i.push(...sd(`sample${y(s)}`,e,c===`texture_2d_array<f32>`,o));let l=n?.[e]===1?`vUV1`:`vUV`;o&&r.has(l)&&a.push(`vec2 ${s}UV = ${l};`)}return{textureGetters:i.join(`
`),material:a.join(`
  `)}}}}var cd=new g({}),ld={direct:[ei,od,Z(`direct`)],merged:[ei,id,Z(`merged`)]},ud={name:`layout`,outputs:{color:`vec4<f32>`},interStage:{vNormal:`vec3<f32>`,vUV:`vec2<f32>`,vPosition:`vec3<f32>`,vMaterialIndex:`u32`}},dd={bindGroups:[{name:`global`,ubo:!0},`camera`,`pipe`,`batch`],gl:{vertex:`#version 300 es

{{header}}
{{textureGetters}}

void main() {
  vMaterialIndex = 0u;
  vec4 position = vec4(0.0, 0.0, 0.0, 1.0);
  vec3 normal = vec3(0.0, 0.0, 1.0);
  vec3 tangent = vec3(0.0);
  vec2 uv = vec2(0.0);
  mat4 modelMatrix = mat4(1.0);

  {{fetch}}

  {{input}}

  {{storeAccess}}

  {{deform}}

  {{beforeTransform}}

  vec4 worldPosition = modelMatrix * position;
  mat3 modelMatrix3 = mat3(modelMatrix);
  vec3 normalScale = 1.0 / vec3(
    dot(modelMatrix3[0], modelMatrix3[0]),
    dot(modelMatrix3[1], modelMatrix3[1]),
    dot(modelMatrix3[2], modelMatrix3[2])
  );
  vec3 worldNormal = modelMatrix3 * (normal * normalScale);
  gl_Position = uViewProjectionMatrix * worldPosition;

  {{afterTransform}}

  {{end}}

  vPosition = worldPosition.xyz;
  vNormal = worldNormal;
  vUV = uv;
}`,fragment:`#version 300 es

{{header}}

{{textureGetters}}

void main() {
  {{declareOutputs}}
  vec3 normal = normalize(vNormal);
  vec3 albedo = vec3(1.0);
  vec3 finalColor;
  float alpha = 1.0;

  {{storeAccess}}

  {{material}}

  finalColor = albedo;

  {{lighting}}

  finalColor *= inputExposure(uExposure, uDisplayExposure);

  {{end}}

  outputs.color = vec4(finalColor * alpha, alpha);

  {{writeOutputs}}
}`}},ef=class{static extension={type:[n.WebGLSystem],name:`material3d`};_destroyed=!1;_renderer;_shaderCache=new Map;_materialStoreBuffer=null;constructor(e){this._renderer=e}get materialStoreBuffer(){return this._materialStoreBuffer??=new cn({alignment:this._renderer.limits.minUniformBufferOffsetAlignment,rendererType:this._renderer.type})}compileViewShader(e,t){let n=q({bits:[Y,nr,...e],template:t,useLocations:!1});return w(n.bits,t),s.from({gl:n,groups:{},groupMap:n.groupMap})}compilePassShader(e,t,n,r,i={}){let{inputs:a,form:o=`direct`,bind:s=!0,plugins:c,instanceLayout:l,materialRowBitGl:u}=i,d=this._buildPassDescriptor(e,t,n,u,a);if(c||(or(r),or(d.bitsGl)),s){let t=this.materialStoreBuffer;t.register(e),t.update()}let f=this.compileShader(r,d,e,c,l,o);return s&&f.bindsMaterial&&(f.shader.groups[3]=o===`merged`?e._getMergedBindGroup():e._getBindGroup()),f}bindMaterial(e,t){e.groups[3]&&(t._refreshTextureBindings(),e.groups[3]=t._getBindGroup())}compileIsolatedShader(e,t,n){let r=q({bits:e,template:t,useLocations:!1});return s.from({gl:r,groups:n,groupMap:r.groupMap})}compileShader(e,t,n,r=[],i,a=`direct`){let o=[...e],c=``;for(let t=0;t<e.length;t++)S(e[t]),c+=`${e[t].name}|`;(t.includeGlobal??!0)&&(o.push(Y),c+=`${Y.name}|`),(t.includeCamera??!0)&&(o.push(nr),c+=`${nr.name}|`);let l=t.bitsGl,u=n._materialLayoutBit,d=j(l),f=d>=0,p=!1;for(let e=0;e<l.length;e++)e===d&&o.push(u),o.push(l[e]),p||=l[e].interStage?.vUV1!==void 0;c+=t.keyGl,i&&ia(o)&&(c+=`|inst:${i.key}`);let m=f&&p?n._textureUvSets:void 0;m&&(c+=`|uvSets:${m.join(``)}`),f&&(c+=`|${u.name}|${a}`);let h=this._shaderCache.get(c);if(!h){let e=q({bits:o,template:t.template,extraPlugins:[...f?ld[a]:[],...r],inputs:{instanceLayout:i,textureUvSets:m},useLocations:!1,overrides:t.overrides,outputLocations:t.outputLocations});if(w(e.bits,t.template),f){let t=D(e.bits);it(t,n),nt(t,n)}h={shader:s.from({gl:{...e,name:c},groups:{},overrides:t.overrides,groupMap:e.groupMap}),bindsMaterial:f},this._shaderCache.set(c,h)}return h}_buildPassDescriptor(e,t,n,r,i){let a=e._passes[t.bit]?.shaderDescriptor||t.descriptor?.shaderDescriptor;if(a?.template)return a;if(a&&!t.level)throw Error(`[MaterialSystemGl] The '${t.name}' pass draws ${e.constructor.name} with a shader that has no template. Give the pass a \`level\`, such as 'shape', to draw it with the material's own bits, or give the shader a template of its own.`);let o=e.fog?n._fogBit:null,s=n._toneMappingBit,c=!!i?.color&&e.vertexColors,l=er(e,s,!!o||c),u=e.getPrimaryDescriptor(n),d=r?[Y,ud,r,l]:[Y,ud,l],f=d.length;i?.normal&&d.push(aa);let m=e._textureUvSets;i?.uv&&d.push(dn(i.uv)),i?.uv1&&m.includes(1)&&d.push(na(i.uv1)),e.doubleSided&&d.push(tr),e.flatShading&&d.push(st);let h=e.textures.normal,g=!!i?.tangent,v=!!i?.uv||!!i?.uv1&&m[e._slotByName.normal]===1;h&&h!==re&&v&&d.push(g?ut:ln),c&&d.push(ct);let y=e.lit;i?.billboardBit&&d.push(i.billboardBit);let x=i?.shapeBits;if(x)for(let e=0;e<x.length;e++)d.push(x[e]);for(let e=0;e<u.bitsGl.length;e++){let t=u.bitsGl[e];d.push(g?b(t):t)}e.alphaMode===`opaque`&&d.push(en),o&&d.push(o),l!==tn&&s&&d.push(e._skipsToneCurve?A:s),y&&d.push(i?.receiveShadow!==!1&&n._hasShadows?oc[n.shadowFilter]:on,_(s!==null));let S=t.level,C=S!==void 0&&S!==`color`,w=C?void 0:u.template,T=p(d,t,!!w),E=u.overrides;if(C){let e=f;for(let t=f;t<d.length;t++)ii(d[t],S)&&(d[e++]=d[t]);d.length=e}if(a)for(let e=0;e<a.bitsGl.length;e++)d.push(a.bitsGl[e]);let D=e._passes[t.bit]?.extraBits;if(D)for(let e=0;e<D.length;e++)d.push(D[e]);return cd.update({bitsGl:d,template:w??dd,overrides:{...C&&E?dr(E,d):E,...a?.overrides},outputLocations:T,includeGlobal:!1})}destroy(){if(!this._destroyed){this._destroyed=!0;for(let{shader:e}of this._shaderCache.values())e.destroy();this._shaderCache=null,this._materialStoreBuffer?.destroy(),this._materialStoreBuffer=null}}},tf=class extends an{constructor(e){let t=m();t.depthTest=!0,t.culling=!0,t.clockwiseFrontFace=!0,t.blend=!1,super({renderer:e.renderer,name:`shadow`,description:`Renders shadow-casting scene geometry into each light shadow map.`,bit:x.SHADOW,shadowMapHandle:e.shadowMapHandle,level:`cutout`,descriptor:{state:t,shaderDescriptor:{bitsGl:[sn]}}})}_applyZRangeFix=!1;render(e){let{view3d:t,lights:n}=e;this._bindShadowSource(t,this.renderTarget.depthStencilTexture);let r=this.pipe.renderer,i=t._pipesByMode[this._drawOptions.mode],a=this._drawOptions;r.colorMask.setMask(0);for(let t of n){if(!O(t))continue;let n=tt(t);for(let o=0;o<n;o++){let n=this._cascadeSlot(t,o);if(n.needsRender){r.renderTarget.bind({target:this.renderTarget,clear:!0,layer:t._shadowDataIndex+o}),a.passUid=n.uid,a.cameraData=n.cameraData,a.cullFrustum=n.cameraData.frustum;for(let t=0;t<i.length;t++)i[t].draw(a,e)}}this._completeShadowUpdate(t)}r.colorMask.setMask(15),e.activeTarget=null}},nf=0xcccccc,rf=new l,Q=new i,$={x:0,y:0},af=class{static extension={type:[n.WebGLPipes],name:`view3d`};renderer;_viewport=new i;_managedViews;_destroyed=!1;_colorOutputDraw=null;constructor(e){this.renderer=e,this._managedViews=new lr(e)}createShadowPass(e){return new tf({renderer:this.renderer,shadowMapHandle:e.shadowMapHandle})}setViewport(e){this.renderer.gl.viewport(e.x,e.y,e.width,e.height)}_depthClearState=null;clearDepth(e){if(!this._depthClearState){let e=new at;e.depthMask=!0,e.depthTest=!1,e.culling=!1,e.blend=!1,this._depthClearState=e}let t=this.renderer.gl,n=e.activeViewport;this.renderer.state.set(this._depthClearState),t.enable(t.SCISSOR_TEST),t.scissor(n.x,n.y,n.width,n.height),this.renderer.renderTarget.clear(this.renderer.renderTarget.renderTarget,ot.DEPTH),t.disable(t.SCISSOR_TEST)}copyColor(e,t,n){let{target:r,viewport:i}=e;if(!r.colorTexture)return;let a=t.frame,o=t.source.resolution;$.x=Math.round(a.x*o),$.y=Math.round(a.y*o),this.renderer.renderTarget.copyToTexture(r,t,Q.copyFrom(i),Q,$),n.activeTarget=null}outputColor(e,t,n,r){let{target:i}=e;if(!i.colorTexture)return;let a=this.renderer.renderTarget;(this._colorOutputDraw??=new ci(this.renderer)).draw(this,e,t,r),a.finishRenderPass(),n.activeTarget=null}generateMips(e,t){let n=t.view3d._graph.getTexture(e,t).source;this.renderer.renderTarget.bind({target:t.defaultTarget,clear:ot.NONE}),t.activeTarget=null,n.updateMipmaps()}resolveColor(){this.renderer.renderTarget.finishRenderPass()}copyDepth(e,t,n){let{target:r,viewport:i}=e;r.depthStencilTexture&&($.x=0,$.y=0,this.renderer.renderTarget.copyDepthTexture(r,t,Q.copyFrom(i),Q,$),n.activeTarget=null)}validateRenderable(){return!1}addRenderable(e,t){this.renderer.renderPipes.batch.break(t),t.add(e)}updateRenderable(){}execute(e){if(!e.isRenderable)return;let t=X(e,this.renderer),n=this.renderer.renderTarget.renderTarget;e._ensureInitialized(this.renderer,t,n.colorTexture.source.resolution),this._managedViews.track(e);let r=e.environment;r&&t.globalBindGroup.setResource(this.renderer.environment3d.getBrdfLut().source,`uBrdfLutTexture`);let i=this.renderer.environment3d.getPrefilteredEnvironment(r);t.globalBindGroup.setResource(i,`uEnvironmentTexture`),t.globalUniformGroup.uniforms.uEnvironmentMaxMipLevel=i.mipLevelCount-1;let a={view3d:e,lights:e.lights,defaultTarget:n,defaultFrontFaceInverted:!1,activeTarget:null,needsDepthClear:!0,viewport:this._viewport,activeViewport:this._viewport,globalBindGroup:t.globalBindGroup,renderer:this.renderer};if(!ai(e,a))return;let o=e._pipes;for(let e=0;e<o.length;e++)o[e].update?.(a);let s=this.renderer.material3d._materialStoreBuffer;s&&(s.update(),t.lastMaterialStoreBufferVersion!==s.bufferVersion&&(t.lastMaterialStoreBufferVersion=s.bufferVersion,e._invalidateDrawCaches()),t.globalBindGroup.setResource(s.texture.source,`uMaterialStorage`)),this.prepareView(a),e._graph.run(a)}destroy(){this._destroyed||(this._destroyed=!0,this._managedViews.destroy(),this._colorOutputDraw?.destroy(),this._colorOutputDraw=null,this._depthClearState=null)}prepareView(e){let{view3d:t,lights:n}=e;rn(t,n,X(t,this.renderer)),this._updateGlobalUniforms(t)}_updateGlobalUniforms(e){let{fog:t}=e,n=X(e,this.renderer),r=n.globalUniformGroup.uniforms;if(r.uTime=performance.now()/1e3,r.uExposure=e.exposure,r.uDisplayExposure=e.exposure**(1/2.2),t){rf.setValue(t.color??nf),C(r.uFogColor,0,rf,e.exposure);let n=r.uFogParams;n[0]=t.near||0,n[1]=t.far||99999999,n[2]=t.density||0}n.globalUniformGroup.update()}};a.add(ar,ic,ef,af);export{ls as GL_STATE_KEY_RANGE,ef as MaterialSystemGl,as as Mesh3DBatcherGl,nc as MeshAdaptorGl,ic as MeshSystemGl,tf as ShadowRenderPassGl,af as View3DPipeGl,V as WGSL_TO_GLSL_BINDING_TYPE,B as WGSL_TO_GLSL_TYPE,q as compileGlslSource,ns as createMeshPipeBindGroupGl,Z as createTexturesPluginGl,N as generateGlslStructAccessor,X as getGlobalGlData,Y as globalBitGl,dc as glslAttributesPlugin,sl as glslBindingsPlugin,dl as glslFragmentOutputsPlugin,eu as glslGroupMapPlugin,tu as glslHeadersPlugin,su as glslInterStagePlugin,cu as glslOverridesPlugin,uu as glslPrecisionPlugin,nd as glslStageSlotsPlugin,eo as instanceAccessPluginGl,U as mat2ColumnMember,F as materialRowBitGl,id as materialTextureAccessPluginGl,od as materialUniformAccessPluginGl,ts as meshPipePluginsGl,oo as meshPipeVertexBitGl,L as meshShaderBitsGl,co as morphTargetBitGl,lo as morphTargetNormalBitGl,tc as packGlBatchKey,oc as shadowBitsGl,uo as skinningBitGl,H as uniformBlockInstanceName};