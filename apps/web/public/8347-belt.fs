FeatureScript 2500;
import(path : "onshape/std/geometry.fs", version : "2500.0");

// FTC 8347 | Flat, open belt on parallel shafts. Dimensions in mm.
// Select two shaft centres in order, or use the XY plane and centre distance.
const LEFT_DIAMETER = { (millimeter) : [20, 80, 96] } as LengthBoundSpec;
const RIGHT_DIAMETER = { (millimeter) : [20, 48, 96] } as LengthBoundSpec;
const SPACING = { (millimeter) : [100, 160, 240] } as LengthBoundSpec;
const WALL = { (millimeter) : [1, 6, 12] } as LengthBoundSpec;
const WIDTH = { (millimeter) : [0.5, 8, 100] } as LengthBoundSpec;

function drawLoop(sk is Sketch, prefix is string, a, b, distance)
{
    const slope = (a - b) / distance;
    const rise = sqrt(1 - slope * slope);
    const upper = vector(slope, rise);
    const lower = vector(slope, -rise);
    const right = vector(1, 0) * distance;
    skLineSegment(sk, prefix ~ "top", {
            "start" : upper * a, "end" : right + upper * b });
    skArc(sk, prefix ~ "right", {
            "start" : right + upper * b,
            "mid" : right + vector(1, 0) * b,
            "end" : right + lower * b });
    skLineSegment(sk, prefix ~ "bottom", {
            "start" : right + lower * b, "end" : lower * a });
    skArc(sk, prefix ~ "left", {
            "start" : lower * a,
            "mid" : vector(-1, 0) * a,
            "end" : upper * a });
}

annotation { "Feature Type Name" : "8347 Open Belt" }
export const openBelt8347 = defineFeature(function(context is Context, id is Id, definition is map)
    precondition
    {
        annotation { "Name" : "Use two centres in XY" }
        definition.useCentres is boolean;
        if (definition.useCentres)
        {
            annotation { "Name" : "First centre", "Filter" : EntityType.VERTEX, "MaxNumberOfPicks" : 1 }
            definition.first is Query;
            annotation { "Name" : "Second centre", "Filter" : EntityType.VERTEX, "MaxNumberOfPicks" : 1 }
            definition.second is Query;
        }
        else
        {
            annotation { "Name" : "Centre distance" }
            isLength(definition.spacing, SPACING);
        }
        annotation { "Name" : "First diameter" }
        isLength(definition.left, LEFT_DIAMETER);
        annotation { "Name" : "Second diameter" }
        isLength(definition.right, RIGHT_DIAMETER);
        annotation { "Name" : "Radial thickness" }
        isLength(definition.wall, WALL);
        annotation { "Name" : "Axial width" }
        isLength(definition.width, WIDTH);
    }
    {
        const a = definition.left / 2;
        const b = definition.right / 2;
        var startPoint = vector(0, 0, 0) * millimeter;
        var xDirection = vector(1, 0, 0);
        var distance = definition.spacing;
        if (definition.useCentres)
        {
            startPoint = evVertexPoint(context, { "vertex" : definition.first });
            const delta = evVertexPoint(context, { "vertex" : definition.second }) - startPoint;
            distance = norm(delta);
            if (abs(delta[2]) > 0.000001 * millimeter)
                throw regenError("Centres must have the same Z coordinate.");
            if (distance <= a + b)
                throw regenError("Increase the centre distance so the pulleys clear each other.");
            xDirection = normalize(delta);
        }
        const normal = vector(0, 0, 1);
        const sketchId = id + "beltSection";
        const sk = newSketchOnPlane(context, sketchId, {
                "sketchPlane" : plane(startPoint, normal, xDirection) });
        drawLoop(sk, "inner", a, b, distance);
        drawLoop(sk, "outer", a + definition.wall, b + definition.wall, distance);
        skSolve(sk);
        opExtrude(context, id + "belt", {
                "entities" : qSketchRegion(sketchId, true),
                "direction" : normal,
                "endBound" : BoundingType.BLIND,
                "endDepth" : definition.width });
        opDeleteBodies(context, id + "cleanup", {
                "entities" : qCreatedBy(sketchId, EntityType.BODY) });
    });
