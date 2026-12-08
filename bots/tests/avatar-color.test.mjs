import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import {avatarBackingColor,luminance} from '../client/avatar-color.ts';
const light = hex => luminance([1,3,5].map(index=>parseInt(hex.slice(index,index+2),16)));
const contrast=(a,b)=>(Math.max(light(a),light(b))+.05)/(Math.min(light(a),light(b))+.05);
test('solid avatar shades preserve the colored silhouette and boundary on light, dark and active shelves',()=>{
  for(const face of ['#80B9E8','#83CBAC','#15231D','#ffffff','#000000','#b46caf','#a2adbc']) {
    for(const surface of ['#1a2029','#252d38','#ffffff','#edf0f4']) {
      const backing=avatarBackingColor(face,surface,'#606b78');
      assert.match(backing,/^#[\da-f]{6}$/i);
      assert.ok(contrast(backing,face)>=2, `${face}/${surface}: face ${backing}`);
      assert.ok(contrast(backing,surface)>=3, `${face}/${surface}: shelf ${backing}`);
    }
  }
});
test('a symbolic native theme keeps its own contrasting foreground token',()=>{
  assert.equal(avatarBackingColor('#80B9E8','var(--surface)','var(--foreground)'),'var(--foreground)');
});
