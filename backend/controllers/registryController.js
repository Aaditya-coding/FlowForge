const { ACTION_REGISTRY, CONDITION_OPERATORS, TRIGGER_REGISTRY } = require('../config/registry');

const listTriggers = (req, res) => {
  return res.status(200).json({ triggers: TRIGGER_REGISTRY });
};

const listActions = (req, res) => {
  return res.status(200).json({ actions: ACTION_REGISTRY });
};

const getRegistry = (req, res) => {
  return res.status(200).json({
    triggers: TRIGGER_REGISTRY,
    actions: ACTION_REGISTRY,
    conditionOperators: CONDITION_OPERATORS,
  });
};

module.exports = {
  listTriggers,
  listActions,
  getRegistry,
};
