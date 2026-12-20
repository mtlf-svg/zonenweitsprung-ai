#!/bin/bash
# usage: shadow_run.sh outdir  (alle Fälle, 2 parallel)
cd /home/claude/zwsm; OUT=$1; mkdir -p $OUT
node -e '
const suns={fwd:[0.5,-0.7],back:[-0.6,-0.4],side:[0,-1.0],lowfwd:[1.2,-0.5],lowback:[-1.2,-0.5]};
const cases=[];
for(const [sn,sun] of Object.entries(suns)) for(const tint of [null,[1,0.92,0.7]]) for(const post of ["stand","stay"]) for(const cam of ["side","sideHigh"]) {
  const id=[sn,tint?"blue":"neu",post,cam].join("_");
  cases.push({id,cfg:{seed:3,plant:true,takeoffX:-0.12,sun,shadowStrength:0.55,shadowTint:tint,post,stayX:6.4,camName:cam,w:640,h:360}});
}
require("fs").writeFileSync(process.argv[1]+"/cases.json",JSON.stringify(cases));
console.log(cases.length);' $OUT
node -e '
const c=require(process.argv[1]+"/cases.json");const n=4;
for(let i=0;i<n;i++)require("fs").writeFileSync(process.argv[1]+"/part"+i+".json",JSON.stringify(c.filter((_,k)=>k%n===i)));' $OUT
for i in 0 1 2 3; do (node test/shadow1.js "$(cat $OUT/part$i.json)" > $OUT/res$i.json 2> $OUT/err$i.txt &) ; done
