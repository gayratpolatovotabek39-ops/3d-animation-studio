/* Mediabunny (github.com/Vanilagy/mediabunny, MPL-2.0) ustidagi yupqa qatlam: eski mp4-muxer bilan bir xil chaqiruvlar
   (addVideoChunk / addAudioChunk / finalize / target.buffer). mp4-muxer eskirgan, Mediabunny — uning davomchisi:
   to'g'riroq MP4, AAC ovoz, bir nechta yo'lak. Har yo'lakning paketlari o'z navbatida, tartib bilan qo'shiladi. */
(function(){
  if (!window.MB) return;
  const M = window.MB;
  class MBMux {
    constructor(o){
      this.out = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
      this.vs = new M.EncodedVideoPacketSource(o.video.codec);
      this.out.addVideoTrack(this.vs, { frameRate: o.video.frameRate });
      if (o.audio){ this.as = new M.EncodedAudioPacketSource(o.audio.codec); this.out.addAudioTrack(this.as); }
      this.err = null; this.target = { buffer: null }; this.na = 0;
      const st = this.out.start().catch(e => { this.err = this.err || e; });
      this.vq = st; this.aq = st;
    }
    addVideoChunk(ch, meta){ const p = M.EncodedPacket.fromEncodedChunk(ch);
      this.vq = this.vq.then(() => this.err ? null : this.vs.add(p, meta)).catch(e => { this.err = this.err || e; }); }
    addAudioChunk(ch, meta){ if (!this.as) return; const p = M.EncodedPacket.fromEncodedChunk(ch); this.na++;
      this.aq = this.aq.then(() => this.err ? null : this.as.add(p, meta)).catch(e => { this.err = this.err || e; }); }
    async finalize(){
      await this.vq; await this.aq; if (this.err) throw this.err;
      await this.out.finalize(); this.target.buffer = this.out.target.buffer; return this.target.buffer;
    }
  }
  window.MBMux = MBMux;
})();
