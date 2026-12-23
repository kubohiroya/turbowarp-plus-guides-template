// SPDX-License-Identifier: MPL-2.0
import {addGuideNavigation as navigate} from './guide-navigation.mjs';

export function addGuideNavigation(root, course) {
    return navigate(root, course, {includeScripts: true});
}
