/* Generated CCCBDB loader. Ordered classic scripts preserve file:// support. */
(function(root){"use strict";
var names=["cccbdb-ea.part-001.js","cccbdb-ea.part-002.js","cccbdb-ea.part-003.js","cccbdb-ea.part-004.js","cccbdb-ea.part-005.js","cccbdb-ea.part-006.js","cccbdb-ea.part-007.js","cccbdb-ea.part-008.js","cccbdb-ea.part-009.js","cccbdb-ea.part-010.js"];
var parts=typeof module==="object"&&module.exports?names.map(function(name){return require("./"+name);}):root.GGA_CCCBDB_PARTS;
if(!parts||parts.length!==names.length||names.some(function(_,i){return typeof parts[i]!=="string";}))throw new Error("CCCBDB data parts are missing; restore all generated data files.");
var packed=JSON.parse(parts.join(""));
var strings=packed.strings,layouts=packed.layouts,textFields=packed.textFields,data=packed.data;
data.species.forEach(function(species){species.records=species.records.map(function(row){var record={};layouts[row[0]].forEach(function(key,i){var value=row[i+1];record[key]=textFields[key]&&value!==null?strings[value]:value;});return record;});});
if(typeof module==="object"&&module.exports)module.exports=data;
if(root)root.GGA_CCCBDB=data;
if(root)delete root.GGA_CCCBDB_PARTS;
})(typeof globalThis!=="undefined"?globalThis:this);
