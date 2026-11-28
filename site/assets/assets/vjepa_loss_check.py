"""Check the expectation/median substitution in V-JEPA Sec. 3.1 using a binary channel."""
from fractions import Fraction as F

def losses(flip):
    joint = {(target, feature): (1 - flip if target == feature else flip) / 2
             for target in (0, 1) for feature in (0, 1)}
    expected_loss, expected_mad = F(0), F(0)
    for feature in (0, 1):
        mass = sum(joint[target, feature] for target in (0, 1))
        median = int(joint[1, feature] > mass / 2)
        errors = {abs(target - median): joint[target, feature] for target in (0, 1)}
        expected_loss += errors[1]
        expected_mad += mass * int(errors[1] > mass / 2)
    return expected_loss, expected_mad

for flip in (F(1, 5), F(3, 10)):
    loss, mad = losses(flip)
    assert loss == flip and mad == 0
    print(f'flip={flip} expected_absolute_error={loss} conditional_MAD={mad}')
