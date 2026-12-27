import assert from "node:assert/strict";
import { compare, nutrients, productBudget, tissue, waterBudget } from "../src/care.ts";

const near = (a,b) => assert.ok(Math.abs(a - b) < 1e-8);
const garden = waterBudget("2","4","5","10","growth",null);
near(garden.remaining, 30.8);
near(garden.perPlant, 7.7);
near(waterBudget("2","4","0","0","mid","4").target, 32.2);
near(waterBudget("2","4","10","0","initial","0").remaining, 0);
for (const bad of ["","-1","Infinity","NaN","0.5"]) {
  assert.equal(waterBudget("2",bad,"0","0","initial",null),null);
}
assert.equal(waterBudget("2","1","0","0","late",""),null);
assert.equal(waterBudget("2","1","0","","late",null),null);
assert.equal(nutrients("2","20","30",""),null);
assert.equal(nutrients("0","0","0","0"),null);
const grams = nutrients("10","100","50","80");
near(grams.n,100);
near(grams.p,22);
near(grams.k,66.4);
const product = productBudget(grams,["10","10","10"]);
near(product.grams,500);
assert.deepEqual(product.remaining,[50,0,30]);
near(productBudget(grams,["46","0","0"]).grams,217.39);
near(productBudget(nutrients("1","0","2","3"),["1","1","1"]).grams,0);
for(const grade of [["","",""],["0","0","0"],["60","50","0"],["-1","10","12"]]){
  assert.equal(productBudget(grams,grade),null);
}
near(waterBudget("2","4","0","0","late","4",.85).target,23.8);
assert.equal(waterBudget("2","4","0","0","late","4",null),null);
assert.equal(tissue.length,12);
for (const [, , low, high, unit] of tissue) {
  assert.equal(compare("",low,high,unit),"Unknown");
  assert.equal(compare("-1",low,high,unit),"Check value");
  assert.equal(compare("0",low,high,unit),"Below");
  assert.equal(compare(String(low),low,high,unit),"In range");
  assert.equal(compare(String(high),low,high,unit),"In range");
  assert.equal(compare(String(high+1),low,high,unit),"Above");
}
console.log("Water, element conversions and all tissue ranges passed.");
