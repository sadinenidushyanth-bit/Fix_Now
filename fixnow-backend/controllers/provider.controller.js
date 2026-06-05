const { db } = require('../config/firebase');

const listProviders = async (req, res, next) => {
  try {
    const snapshot = await db.collection('providers').get();
    const providers = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    res.json(providers);
  } catch (error) {
    next(error);
  }
};

const getProvider = async (req, res, next) => {
  try {
    const snapshot = await db.collection('providers').doc(req.params.providerId).get();
    if (!snapshot.exists) return res.status(404).json({ error: 'Provider not found' });
    res.json({ id: snapshot.id, ...snapshot.data() });
  } catch (error) {
    next(error);
  }
};

const updateStatus = async (req, res, next) => {
  try {
    await db.collection('providers').doc(req.params.providerId).update({
      status: req.body.status,
      updatedAt: new Date()
    });
    res.json({ message: 'Provider status updated' });
  } catch (error) {
    next(error);
  }
};

module.exports = { listProviders, getProvider, updateStatus };
