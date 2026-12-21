// WebGL2 光暈後製：把煙火光軌擴散成柔光，並清掉暗部殘影
const VERTEX=`#version 300 es
out vec2 uv;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=vec2(p.x,1.-p.y);
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const FRAGMENT=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform sampler2D light,sky;
uniform float time,soft,title;
vec3 glow(float lod){
  vec2 r=.75*exp2(lod)/vec2(textureSize(light,0));
  vec3 sum=.25*(textureLod(light,uv+r,lod).rgb+textureLod(light,uv-r,lod).rgb
    +textureLod(light,uv+vec2(r.x,-r.y),lod).rgb+textureLod(light,uv+vec2(-r.x,r.y),lod).rgb);
  // 扣掉光軌淡出後殘留的最低亮度
  return max(sum-.026,0.);
}
void main(){
  // 邊緣輕微色散，像透過鏡頭看煙火
  vec2 shift=(uv-.5)*.0022*(1.-soft);
  vec3 core=vec3(textureLod(light,uv+shift,0.).r,textureLod(light,uv,0.).g,textureLod(light,uv-shift,0.).b);
  float peak=max(core.r,max(core.g,core.b));
  core*=smoothstep(.025,.11,peak);
  vec3 bloom=glow(2.)*.55+glow(3.)*.6+glow(4.)*.65+glow(5.)*.6+glow(6.)*.5;
  bloom*=mix(.4,1.,title);
  vec3 c=core*1.75+bloom*mix(1.25,.5,soft);
  float grey=dot(c,vec3(.299,.587,.114));
  c=max(mix(vec3(grey),c,1.45),0.);
  c=1.-exp(-c*mix(1.5,.9,soft));
  // 中央標題後方壓低亮度
  float center=1.-smoothstep(.25,1.,length((uv-vec2(.5,.5))/vec2(.36,.3)));
  c*=1.-.6*center*title;
  float twinkle=mix(.7+.3*sin(time*1.7+uv.x*90.+uv.y*57.),.8,soft);
  c+=texture(sky,uv).rgb*twinkle;
  color=vec4(c,max(c.r,max(c.g,c.b))*.6);
}`;
export class GlowPass{
  // 不支援 WebGL2 時回傳 null，由呼叫端改用 Canvas 2D
  static create(canvas){
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false});
    return gl?new GlowPass(canvas,gl):null;
  }
  constructor(canvas,gl){
    this.gl=gl;
    this.setup();
    canvas.addEventListener('webglcontextlost',e=>e.preventDefault());
    canvas.addEventListener('webglcontextrestored',()=>this.setup());
  }
  setup(){
    const gl=this.gl,program=gl.createProgram();
    for(const [type,source] of [[gl.VERTEX_SHADER,VERTEX],[gl.FRAGMENT_SHADER,FRAGMENT]]){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source);gl.compileShader(shader);gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)&&!gl.isContextLost())throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    this.textures=['light','sky'].map((name,unit)=>{
      const texture=gl.createTexture();
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,unit?gl.LINEAR:gl.LINEAR_MIPMAP_LINEAR);
      gl.uniform1i(gl.getUniformLocation(program,name),unit);
      return texture;
    });
    this.time=gl.getUniformLocation(program,'time');
    this.title=gl.getUniformLocation(program,'title');
    this.soft=gl.getUniformLocation(program,'soft');
    this.skyReady=false;
  }
  upload(unit,source){
    const gl=this.gl;
    gl.activeTexture(gl.TEXTURE0+unit);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
  }
  resize(){this.skyReady=false}
  draw(light,sky,time,gentle,title){
    const gl=this.gl;
    if(gl.isContextLost())return;
    if(!this.skyReady){this.upload(1,sky);this.skyReady=true}
    this.upload(0,light);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1f(this.time,time);
    gl.uniform1f(this.title,title);
    gl.uniform1f(this.soft,gentle?1:0);
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
}
