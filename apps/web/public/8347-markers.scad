// FTC 8347 / CC BY 4.0. Millimetres. Print flat, raised bars upward.
bars = 1; // [1,2]
width = 90;
depth = 48;
base = 4;
chamfer = 4;
rib_width = 4;
rib_height = 2;
pitch = 10;
assert(bars == 1 || bars == 2);
assert(width >= 74 && depth >= 32 && base >= 2);
assert(chamfer > 0 && chamfer < 8);
assert(rib_width >= 2 && rib_width < pitch && 10 + (bars-1)*pitch + rib_width < width-48);
assert(rib_height > 0);
linear_extrude(height = base)
    polygon([[chamfer,0], [width-chamfer,0], [width,chamfer],
             [width,depth-chamfer], [width-chamfer,depth], [chamfer,depth],
             [0,depth-chamfer], [0,chamfer]]);
for (i = [0:bars-1])
    translate([10 + i*pitch, 8, base - 0.2])
        cube([rib_width, depth - 16, rib_height + 0.2]);
