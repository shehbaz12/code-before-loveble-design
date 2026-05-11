const Disaster = require('../models/Disaster');
const DistributionShift = require('../models/DistributionShift');

// Use the shared cached reverse-geocode from map.routes
// (lazy-require to avoid circular dependency at module load time)
function reverseGeocode(locationStr) {
    if (!locationStr) return Promise.resolve('');

    const match = locationStr.match(/(-?\d+\.\d+)[,\s]+(-?\d+\.\d+)/);
    if (!match) return Promise.resolve(locationStr);

    const a = parseFloat(match[1]), b = parseFloat(match[2]);
    const lat = Math.abs(a) <= 90 ? a : b;
    const lng = Math.abs(a) <= 90 ? b : a;

    // Use the shared nominatimReverse (with cache) from map.routes
    const { nominatimReverse } = require('../routes/map.routes');
    return nominatimReverse(lat, lng);
}

// @desc    Get all map data (disasters + distribution points)
// @route   GET /api/map/data
// @access  Public
exports.getMapData = async (req, res) => {
    try {
        const disasters = await Disaster.find({
            status: { $in: ['reported', 'verified', 'active'] }
        }).select('location coordinates disasterType severity peopleAffected needs status comments createdAt');

        const now = new Date();
        const shifts = await DistributionShift.find({
            status: 'active',
            shiftEnd: { $gte: now }
        })
        .populate('organization', 'name contact')
        .select('location coordinates shiftStart shiftEnd totalDistributions organization notes status');

        const disasterList = disasters.filter(d => d.coordinates?.latitude && d.coordinates?.longitude);
        const shiftList    = shifts.filter(s => s.coordinates?.latitude && s.coordinates?.longitude);

        // Geocode all in parallel — cached entries resolve instantly
        const [disasterAddresses, shiftAddresses] = await Promise.all([
            Promise.all(disasterList.map(d => reverseGeocode(d.location))),
            Promise.all(shiftList.map(s => reverseGeocode(s.location)))
        ]);

        const disasterMarkers = disasterList.map((d, i) => ({
            id: d._id,
            type: 'disaster',
            disasterType: d.disasterType,
            location: [d.coordinates.latitude, d.coordinates.longitude],
            severity: d.severity,
            status: d.status,
            peopleAffected: d.peopleAffected,
            needs: d.needs,
            description: d.comments || '',
            address: disasterAddresses[i],
            timestamp: d.createdAt
        }));

        const distributionMarkers = shiftList.map((s, i) => ({
            id: s._id,
            type: 'distribution',
            location: [s.coordinates.latitude, s.coordinates.longitude],
            address: shiftAddresses[i],
            ngoName: s.organization?.name || 'Unknown NGO',
            ngoContact: s.organization?.contact?.phone,
            shiftStart: s.shiftStart,
            shiftEnd: s.shiftEnd,
            totalDistributions: s.totalDistributions,
            notes: s.notes
        }));

        res.status(200).json({
            success: true,
            data: {
                disasters: disasterMarkers,
                distributionPoints: distributionMarkers
            }
        });
    } catch (error) {
        console.error('Get Map Data Error:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching map data',
            error: error.message
        });
    }
};
